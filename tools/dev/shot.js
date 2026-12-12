const { chromium } = require('playwright');
(async()=>{
  const [,, hash, outfile, w] = process.argv;
  const b = await chromium.launch(); const pg = await b.newPage({viewport:{width:+w||1500,height:900}});
  const errs=[]; pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
  await pg.goto('file://' + require('path').resolve(__dirname,'contact.html') + '#'+hash);
  await pg.waitForTimeout(300);
  await pg.screenshot({path:outfile,fullPage:true});
  console.log('errors:',errs.length?errs:'none');
  await b.close();
})();
