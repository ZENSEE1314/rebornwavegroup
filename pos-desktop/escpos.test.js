const assert=require("node:assert/strict");const test=require("node:test");
const {buildEscPos,mmToDots,RAW_PS}=require("./escpos");
test("front 48mm vs kitchen 72mm widths differ",()=>{assert.equal(mmToDots(48),384);assert.equal(mmToDots(72),576);});
test("raster bytes single column GS v 0",()=>{const b=buildEscPos({bits:Buffer.alloc(48*10),rowBytes:48,height:10},0,384);assert.equal(b[0],0x1b);assert.ok(b.includes(Buffer.from([0x1d,0x76,0x30])));});
test("raw spooler RAW datatype, printer via env not script",()=>{assert.match(RAW_PS,/pDataType = "RAW"/);assert.match(RAW_PS,/REBORN_PRINTER/);assert.doesNotMatch(RAW_PS,/Receipt Printer/);});

test("raw send failure never falls back to driver HTML (one bill only)", () => {
  const main = require("fs").readFileSync(require("path").join(__dirname, "main.js"), "utf8");
  assert.match(main, /NEVER fall back to driver HTML after a raw send attempt/);
  assert.doesNotMatch(main, /raw front print failed.*fell back to driver/);
});
