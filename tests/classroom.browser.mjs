/** 用隔离的浏览器和生成的本地文件核查操作，不复用个人浏览器资料。 */
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const input=resolve(process.argv[2]||'dist/workbench.html');
const out=resolve(process.argv[3]||'output/browser-tests');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const problems=[];
try {
    for(const [width,height] of [[1440,900],[390,844],[320,720],[920,720]]) {
        const page=await browser.newPage({viewport:{width,height},hasTouch:width<600,reducedMotion:'reduce',offline:true});
        page.setDefaultTimeout(4500);
        page.on('pageerror',e=>problems.push(width+' '+e.stack));
        page.on('console',m=>{if(m.type()==='error')problems.push(width+' '+m.text());});
        const q=css=>page.locator(css);
        const click=css=>q(css).first().click();
        const text=css=>q(css).first().innerText();
        const shot=async name=>{
            const overflow=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll(
                'header,#workspace,.toolStage,.toolPanel,.toolSplit,#studio[open],.lesson:not([hidden])')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2)
                .map(e=>[e.id||e.className||e.tagName,e.clientWidth,e.scrollWidth]));
            if(overflow.length)problems.push([width,name,overflow]);
            await page.screenshot({path:resolve(out,width+'-'+name+'.png')});
        };
        const tool=async id=>{
            if(!await q('#studio').isVisible())await click('#studioEntry');
            if(await q('#chapters').isVisible()&&!await q('#toolList').isVisible()) await click('#chapters');
            await click('[data-tool="'+id+'"]');
            await q('#workspace[data-lab="'+id+'"] > *').first().waitFor();
        };
        const close=()=>click('#studio [data-close]');
        const set=async (selector,value)=>q(selector).first().evaluate((e,x)=>{
            e.value=x; e.dispatchEvent(new Event('input',{bubbles:true}));
        },value);
        const download=async selector=>{
            const result=page.waitForEvent('download');
            await click(selector);
            const file=await result;
            const path=resolve(out,width+'-'+file.suggestedFilename());
            await file.saveAs(path);
            return path;
        };
        await page.goto(pathToFileURL(input).href);
        try {
            await shot('start');
            await click('nav [data-mode=inspect]');
            await click('#ghost'); assert.equal(await text('#transparencyText'),'72%');
            await click('[data-measure=diameter]');
            await q('#ringList').selectOption('0');
            assert.match(await text('#measurement'),/10 mm/);
            await q('#checkRows input').first().fill('29');
            assert.equal(await text('#checkRows strong'),'冲突');
            if(width===1440)assert.equal(JSON.parse(await readFile(await download('#saveChecks'))).dimension_checks[0].value,29);
            await q('#variantList').selectOption('1');
            await q('#ringList').selectOption('0');
            assert.match(await text('#measurement'),/16 mm/);
            await q('#variantList').selectOption('-1');
            await shot('measure');
            await click('nav [data-mode=section]');await click('[data-axis="3"]');
            await set('#elevation',40);await click('#reverse');
            assert.match(await text('#cutTitle'),/斜切面/);
            await shot('oblique');
            await tool('space');await set('[aria-label="进度"]',100);
            assert.match(await text('.toolMetric'),/实长/);
            await shot('space');
            await tool('sectionCurve');await set('[aria-label=倾角]',0);
            assert.match(await text('.toolMetric'),/^圆/);
            await tool('intersection');await set('[aria-label=横柱偏心]',45);
            assert.equal(await text('.toolMetric'),'两柱外切');
            await set('[aria-label=横柱偏心]',4);await shot('intersection');
            await tool('inverse');await click('[data-choice=three]');
            await click('.heightBoard button:not(:disabled)');
            await click('#workspace .ts-button');await shot('inverse');
            await close();
            console.log(width+'px 通过');
        } catch(error) {
            problems.push([width,error.message]);
            await shot('failure');
        }
        if(width===1440){
            const template=await readFile('skills/cad-teaching-workbench/assets/viewer.html','utf8');
            for(const geometry of [{exercise:'intersection',radius:40,second_radius:24,offset:5},
                {exercise:'inverse',front:[2,1],top:[[1,1]]},{exercise:'sectionCurve',radius:7,height:26,tilt:-21,offset:2},
                {exercise:'space',points:[[4,6,2],[11,40,9],[18,12,25]]}]){
                const tmp=await browser.newPage({offline:true});
                tmp.on('pageerror',e=>problems.push([geometry.exercise,e.message]));
                await tmp.setContent(template.replace('/* MODELS */',JSON.stringify([{name:'独立几何题',notes:[],geometry}])));
                assert.ok(await tmp.locator('#studio').isVisible());
                assert.equal(await tmp.locator('#toolList button').count(),1);
                assert.ok(await tmp.locator('.toolMetric').innerText());
                await tmp.close();
            }
        }
        await page.close();
    }
}finally{
    await browser.close();
}
assert.deepEqual(problems,[]);
