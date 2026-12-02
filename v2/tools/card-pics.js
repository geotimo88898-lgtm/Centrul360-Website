// The Holiday Card's pictures on the offers page (v2/shop.js cardBanner, the owner 2.12: „cardul nostru de sărbători, același
// design”): brand_asset/card/card-490.webp, card-990.webp, card-9900.webp, drawn by api/_lib/card-image.js (the very card she
// gets on WhatsApp) with the name „Pentru tine”, without its light background (the banner gives the light), tilted 4 degrees
// as in the card's ads (api/_lib/card-creative.js), 560 px wide (2x on a phone). Run it again only when the card's design
// changes:
//   NODE_PATH=<a node_modules with @resvg/resvg-wasm> node v2/tools/card-pics.js
// (the WebP is made by Python's PIL, as v2/tools/pic-sizes.py does)
const path = require('path'), fs = require('fs'), os = require('os'), cp = require('child_process');
const REPO = path.join(__dirname, '..', '..');
const CI = require(path.join(REPO, 'api/_lib/card-image.js'));
const OUT = path.join(REPO, 'brand_asset/card');
const WIDTH = 560;
// the card's words in the weights it means (resvg finds a weight by its family name), as card-creative.js cardFonts
const FAM = { 500: 'Inter Medium', 600: 'Inter SemiBold', 700: 'Inter', 800: 'Inter ExtraBold' };
const fam = (w) => FAM[w] || 'Inter';
const cardFonts = (svg) => svg
  .replace(/<tspan font-weight="800">CENTRUL360<\/tspan><tspan font-weight="300">\.COM<\/tspan>/g, '<tspan font-family="Montserrat ExtraBold">CENTRUL360</tspan><tspan font-family="Montserrat Light">.COM</tspan>')
  .replace(/font-family="Inter" font-weight="(\d+)"/g, (m, w) => 'font-family="' + fam(Number(w)) + '"')
  .replace(/<tspan([^>]*) font-weight="(\d+)"/g, (m, a, w) => '<tspan' + a + ' font-family="' + fam(Number(w)) + '"');
// the card, its holly over the corner and its soft shadow, in the picture's own coordinates (1200 x 900)
const CROP = { x: 24, y: 104, w: 1108, h: 756 };
const CARDS = [[490, 1000, false], [990, 2500, false], [9900, 30000, true]]; // api/_lib/card-terms.js CARD_TERMS: what she pays, the credit

(async () => {
  const R = require('@resvg/resvg-wasm');
  await R.initWasm(fs.readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
  const fonts = require(path.join(REPO, 'api/_lib/card-fonts.gen.js')).map((b) => new Uint8Array(Buffer.from(b, 'base64')));
  fs.mkdirSync(OUT, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'card-pics-'));
  for (const [tier, credit, vip] of CARDS) {
    let svg = CI.svgOf({ credit, name: 'Pentru tine', code: '', valid: '30.06.2027', vip });
    // without the light behind it and its snow points (the banner is dark)
    svg = svg.replace(/<rect width="1200" height="900" fill="url\(#kBack\)"\/><rect width="1200" height="900" fill="url\(#kGlow\)"\/>/, '')
      .replace(/(<\/defs>)((?:<circle [^>]*opacity="\.7"\/>)+)/, '$1');
    const inner = cardFonts(svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, ''));
    const out = '<svg xmlns="http://www.w3.org/2000/svg" width="' + CROP.w + '" height="' + CROP.h + '" viewBox="' + CROP.x + ' ' + CROP.y + ' ' + CROP.w + ' ' + CROP.h + '">' +
      '<g transform="rotate(-4 600 465.5)">' + inner + '</g></svg>';
    const png = new R.Resvg(out, { font: { fontBuffers: fonts, defaultFontFamily: 'Inter', loadSystemFonts: false }, fitTo: { mode: 'width', value: WIDTH } }).render().asPng();
    const p = path.join(tmp, tier + '.png'), w = path.join(OUT, 'card-' + tier + '.webp');
    fs.writeFileSync(p, png);
    cp.execFileSync('python3', ['-c', 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], "WEBP", quality=86, method=6, alpha_quality=90)', p, w]);
    console.log(path.relative(REPO, w), fs.statSync(w).size + ' bytes');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
})();
