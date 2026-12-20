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
        const studioButton=label=>q('#workspace').getByRole('button',{name:label,exact:true}).click();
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
            await tool('complete');
            await studioButton('提交判图');
            assert.match(await text('#workspace .toolPanel'),/漏画 2 处/);
            await studioButton('查看错题');
            assert.match(await text('.reviewList'),/待复习 1 题/);
            await close();await page.reload();
            await tool('review');
            await studioButton('重做');
            const coord=async txt=>{
                const field=q('.pointInput input');
                await field.fill(txt);await field.press('Enter');
            };
            await studioButton('虚线');await coord('27,18');await coord('-27,18');
            await studioButton('实线');await coord('27,0');await coord('27,30');
            await studioButton('提交判图');
            assert.match(await text('#workspace .toolPanel'),/100 分/);
            await shot('completion');
            if(width===1440)assert.equal(JSON.parse(await readFile(await download('#workspace button:text-is("导出作答")'))).entities.length,9);
            await tool('review');await studioButton('已订正');
            assert.match(await text('.reviewList'),/尝试 2 次，错 1 次/);
            await tool('cut');
            await studioButton('演示一种解');
            await set('[aria-label=剖切位置]',301);
            await studioButton('比较断面');
            assert.match(await text('#workspace .toolPanel'),/断面吻合/);
            await shot('cut');
            await tool('paper');
            await q('[aria-label=题数]').selectOption('3');await studioButton('重新组卷');
            for(let i=0;i<3;i++){
                await click('.examAnswers button');
                if(i===0)await shot('test');
                await studioButton(i===2?'完成练习':'下一题');
            }
            assert.match(await text('#workspace .toolPanel'),/完成本组练习/);
            await tool('review');
            await studioButton('清空本课记录');await studioButton('确认清空本课记录');
            assert.match(await text('.reviewList'),/共作答 0 次/);
            await tool('assembly');
            await shot('assembly');
            await click('.componentList .toolBar:nth-child(2) button:nth-child(3)');
            assert.match(await text('.toolMetric'),/1 \/ 4/);
            await studioButton('全部显示');await studioButton('合拢');
            await studioButton('逐件拆分');await set('[aria-label=进度]',67);
            if(width===1440)assert.equal(JSON.parse(await readFile(await download('#workspace button:text-is("导出清单")'))).length,4);
            await tool('metal');
            await studioButton('折到第 1 道');
            assert.match(await text('.toolPanel'),/90° \/ 0°/);
            await studioButton('折到第 2 道');await shot('metal');
            assert.match(await text('.toolMetric'),/成形状态/);
            await tool('cad');
            await studioButton('输入练习');
            const cadInput=q('[aria-label=练习输入]');
            await cadInput.fill('BAD');await cadInput.press('Enter');
            assert.match(await text('.toolPanel'),/再试一次/);
            await q('[aria-label=选择当前图层]').selectOption('VISIBLE');
            await cadInput.fill('_.LINE');await cadInput.press('Enter');
            assert.match(await text('.toolPanel'),/本轮答对 2 \/ 3 次/);
            await studioButton('输入练习');await studioButton('下一步');
            await shot('cad');
            await studioButton('播放');await studioButton('暂停');
            await q('[aria-label=跟画视图]').selectOption('top');
            await set('[aria-label=步骤]',99999);
            if(width===1440){
                const stage=await download('#workspace button:text-is("本笔完成图")');
                assert.ok((await readFile(stage,'utf8')).includes('CIRCLE'));
                const packed=await download('#workspace button:text-is("全部分步 ZIP")');
                assert.equal((await readFile(packed)).readUInt32LE(),0x04034b50);
            }
            await close();
            await q('#models').selectOption({label:'一室一厅住宅'});
            await click('nav [data-mode=views]');
            await click('#topPose');
            await shot('residential-views');
            await click('#expandPlan');
            const labels=q('#planDetail .room:visible');
            assert.equal(await labels.count(),3);
            const size=await q('#planDetail').boundingBox();
            await click('#planPlus');
            assert.ok((await q('#planDetail').boundingBox()).width>=size.width*1.95);
            await click('#planNames');
            assert.equal(await labels.count(),0);
            await click('#planNames');
            await click('#planFit');
            assert.equal((await q('#planDetail').boundingBox()).width,size.width);
            await shot('residential-plan');
            await click('#planViewer [data-close]');
            assert.equal(await q('#rooms').isChecked(),true);
            assert.equal(await q('#topPose').getAttribute('aria-pressed'),'true');
            await q('#models').selectOption({label:'轴套装配'});
            assert.equal(await q('#expandPlan').isVisible(),false);
            await click('[data-history=build]');
            await click('#specialLab');await close();
            await q('#models').selectOption({label:'U 形折弯槽'});
            await click('[data-history=build]');
            await click('#nextStep');
            await shot('fold-step');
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
