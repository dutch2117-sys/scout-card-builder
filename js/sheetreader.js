/* Scout Card Builder - read Excel (.xlsx) and CSV files in the browser, no internet or library needed.
   SB.readSpreadsheet(file) -> Promise<{ rows: [[cell, ...], ...], sheet: name }>
   .xlsx is a zip of XML files; we unzip with the browser's built-in DecompressionStream. */
(function (SB) {
  'use strict';

  SB.readSpreadsheet = function (file) {
    var name = (file.name || '').toLowerCase();
    if (/\.(csv|txt|tsv)$/.test(name)) return file.text().then(function (t) { return { rows: SB.parseCSV(t), sheet: file.name }; });
    if (/\.xls$/.test(name)) return Promise.reject(new Error('This is an old-style .xls file. In Excel, use File > Save As > "Excel Workbook (.xlsx)" or "CSV", then upload that.'));
    return file.arrayBuffer().then(readXlsx);
  };

  /* ---------------- CSV ---------------- */
  SB.parseCSV = function (text) {
    text = String(text).replace(/^﻿/, '');
    var first = text.split(/\r?\n/)[0] || '';
    var sep = (first.split('\t').length > first.split(',').length) ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
    var rows = [], row = [], cell = '', q = false, i = 0, c;
    for (; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map(function (r) { return r.map(function (x) { return x.trim(); }); })
      .filter(function (r) { return r.some(function (x) { return x !== ''; }); });
  };

  /* ---------------- zip ---------------- */
  function unzip(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf), eocd = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('This file is not a valid Excel (.xlsx) file.');
    var n = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), files = {};
    var dec = new TextDecoder();
    for (var k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      var off = dv.getUint32(p + 42, true);
      var fname = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      files[fname] = { method: method, csize: csize, off: off };
      p += 46 + nl + xl + cl;
    }
    return {
      names: Object.keys(files),
      text: function (fname) {
        var f = files[fname];
        if (!f) return Promise.resolve(null);
        var lh = f.off, start = lh + 30 + dv.getUint16(lh + 26, true) + dv.getUint16(lh + 28, true);
        var data = u8.subarray(start, start + f.csize);
        if (f.method === 0) return Promise.resolve(dec.decode(data));
        if (f.method !== 8) return Promise.reject(new Error('Unsupported compression in this file.'));
        if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('This browser is too old to open Excel files. Save the file as CSV and upload that instead.'));
        var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).text();
      }
    };
  }

  function xml(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
  function tags(node, t) { return Array.prototype.slice.call(node.getElementsByTagNameNS('*', t)); }
  function colIndex(ref) {
    var m = /^([A-Z]+)/.exec(ref || ''), n = 0;
    if (!m) return -1;
    for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  }

  function readXlsx(buf) {
    var z;
    try { z = unzip(buf); } catch (e) { return Promise.reject(e); }
    var sheetName = 'Sheet1', sheetPath = null;
    return Promise.all([z.text('xl/workbook.xml'), z.text('xl/_rels/workbook.xml.rels'), z.text('xl/sharedStrings.xml')]).then(function (r) {
      var shared = [];
      if (r[2]) shared = tags(xml(r[2]), 'si').map(function (si) { return tags(si, 't').map(function (t) { return t.textContent; }).join(''); });
      if (r[0] && r[1]) {
        var first = tags(xml(r[0]), 'sheet')[0];
        if (first) {
          sheetName = first.getAttribute('name') || sheetName;
          var rid = first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
          tags(xml(r[1]), 'Relationship').forEach(function (rel) {
            if (rel.getAttribute('Id') === rid) {
              var t = rel.getAttribute('Target').replace(/^\//, '');
              sheetPath = /^xl\//.test(t) ? t : 'xl/' + t;
            }
          });
        }
      }
      if (!sheetPath || z.names.indexOf(sheetPath) < 0) {
        sheetPath = z.names.filter(function (f) { return /^xl\/worksheets\/sheet\d*\.xml$/.test(f); }).sort()[0];
      }
      if (!sheetPath) throw new Error('No worksheet found in this file.');
      return z.text(sheetPath).then(function (s) {
        var rows = [];
        tags(xml(s), 'row').forEach(function (rw) {
          var out = [];
          tags(rw, 'c').forEach(function (c, i) {
            var ci = colIndex(c.getAttribute('r'));
            if (ci < 0) ci = out.length;
            var t = c.getAttribute('t'), v = tags(c, 'v')[0], val = '';
            if (t === 's') val = v ? (shared[+v.textContent] || '') : '';
            else if (t === 'inlineStr') val = tags(c, 't').map(function (x) { return x.textContent; }).join('');
            else if (t === 'b') val = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
            else val = v ? v.textContent : '';
            while (out.length < ci) out.push('');
            out[ci] = String(val).trim();
          });
          if (out.some(function (x) { return x !== ''; })) rows.push(out);
        });
        return { rows: rows, sheet: sheetName };
      });
    });
  }

})(window.SB = window.SB || {});
