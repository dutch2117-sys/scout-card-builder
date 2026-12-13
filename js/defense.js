/* Scout Card Builder - defensive front on a card (the coach's own fronts), so the scout team
   sees who they are blocking. play.defense = {front: 'base'|'tiger', players: [{id, x, y}]} or null.
   Defenders are plain circles (no names, coach's choice) and can be dragged like the offense.

   Fronts are taken from the coach's diagrams. Coordinates: u = OL spacings from the ball
   (converted with SB.uToX so they sit over our drawn linemen), y = yards off the ball.
   Drawn with the STRENGTH (tight end side) on the page-left (negative x), as in his diagrams;
   placeDefense flips them to the card's real strength. c: true = corner, lines up on the widest receiver. */
(function (SB) {
  'use strict';

  SB.FRONTS = {
    base: { name: 'Base', pts: [
      { u: -3.0, y: 1.3 },            // edge, head up on the tight end
      { u: -2.0, y: 1.3 },            // tackle
      { u: 0.1, y: 1.3 },             // nose
      { u: 2.0, y: 1.3 },             // tackle
      { u: -1.0, y: 4.8 },            // Mike
      { u: 1.0, y: 4.8 },             // Will
      { u: 3.45, y: 3.5 },            // $ (overhang, weak side)
      { u: -6.9, y: 3.0, c: true },   // corner
      { u: 6.5, y: 3.0, c: true },    // corner
      { u: -3.75, y: 10 },            // strong safety
      { u: 3.6, y: 10 }               // free safety
    ] },
    tiger: { name: 'Tiger', pts: [
      { u: -2.0, y: 1.3 },            // tackle
      { u: 0, y: 1.3 },               // nose
      { u: 2.0, y: 1.3 },             // tackle
      { u: -3.2, y: 2.0 },            // S3
      { u: -1.0, y: 4.0 },            // Mike
      { u: 1.0, y: 4.0 },             // Will
      { u: 5.6, y: 3.4 },             // S2
      { u: -6.15, y: 4.4, c: true },  // corner
      { u: 8.9, y: 3.6, c: true },    // corner
      { u: -2.7, y: 9.7 },            // strong safety
      { u: 5.3, y: 10 }               // free safety
    ] }
  };
  SB.frontName = function (id) { return SB.FRONTS[id] ? SB.FRONTS[id].name : 'No defense'; };

  /* widest eligible receiver on a page side (sign -1 / 1), if he is split outside the box */
  function widest(play, sign) {
    var best = null;
    play.players.forEach(function (p) {
      if (p.type === 'OL' || p.type === 'QB') return;
      if (p.x * sign < 4.9) return;
      if (!best || Math.abs(p.x) > Math.abs(best.x)) best = p;
    });
    return best;
  }

  /* put a front on the card (replaces any defenders already there); front '' or null = no defense */
  SB.placeDefense = function (play, front) {
    var F = SB.FRONTS[front];
    if (!F) { play.defense = null; return play; }
    var ts = SB.tightSide(play), flip = ts === 1 ? -1 : 1;   // diagrams have the strength on the page-left
    play.defense = { front: front, players: F.pts.map(function (q, i) {
      var x = SB.uToX(q.u) * flip;
      if (q.c) {
        var wr = widest(play, x < 0 ? -1 : 1);
        if (wr) x = wr.x;
      }
      return { id: 'd' + (i + 1), x: SB.round(x, 2), y: q.y };
    }) };
    return play;
  };

  /* the front a new card gets (Settings), if it has a formation */
  SB.defaultDefense = function (play) {
    var f = SB.settings && SB.settings.defense;
    if (f == null) f = 'base';
    if (f && play.formation) SB.placeDefense(play, f);
    return play;
  };

  /* line the front up again after the formation / strength changed */
  SB.refitDefense = function (play) {
    if (play.defense && play.defense.front) SB.placeDefense(play, play.defense.front);
    return play;
  };
})(window.SB = window.SB || {});
