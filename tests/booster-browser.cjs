const {chromium}=require("playwright");
const assert=require("node:assert/strict");
(async()=>{const browser=await chromium.launch({headless:true});try{for(const width of [390,1280]){
 const page=await browser.newPage({viewport:{width,height:900}}),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:8765/booster-v2.html");await page.waitForSelector("#dashboard .panel");
 assert.match(await page.locator("#dashboard").innerText(),/Nessun acquisto verificato/);
 await page.click("#demo");await page.waitForSelector(".candidate");await page.click("#analyze");assert.ok(await page.locator("#report").isVisible());
 for(const [symbol,weight] of [["SWDA","60"],["XNAS","40"]]){await page.fill('[name=symbol]',symbol);await page.fill('[name=weight]',weight);await page.click("#weights button");}
 await page.click("#portfolio-analyze");assert.ok(await page.locator("#portfolio-report").isVisible());await page.reload();await page.waitForSelector("#weightrows .line");assert.equal(await page.locator("#weightrows .line").count(),2);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);await page.close();console.log("Browser UI passed at width",width);
 }}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
