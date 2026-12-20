/** 从公开的前端模块构建单文件查看器及两个可选的 Node 工具。 */
import {rolldown} from 'rolldown';
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const skill = 'skills/cad-teaching-workbench';
const encoding = 'utf8';
const {version} = JSON.parse(await readFile('package.json', encoding));

/** 构建为一个没有外置资源的入口，确保离线页面不依赖打包机路径。 */
async function compile(input, platform) {
    const bundle = await rolldown({input: 'web/' + input, platform});
    try {
        const {output} = await bundle.generate({format: platform === 'browser' ? 'iife' : 'esm', minify: true});
        if (output.length !== 1 || !output[0].code) throw new Error('请检查输出分块。');
        return output[0].code;
    } finally {
        await bundle.close();
    }
}

const license = await readFile('node_modules/three/LICENSE', encoding);
const css = (await Promise.all(['workbench', 'labs'].map(name =>
    readFile('web/assets/' + name + '.css', encoding)))).join('\n');
const app = await compile('assets/app.js', 'browser');
const template = (await readFile('web/assets/workbench.html', encoding))
    .replace('__VERSION__', version)
    .replace('/* STYLE */', () => css)
    .replace('/* THREE_LICENSE */', () => license)
    .replace('/* CODE */', () => app.replaceAll('</script', '<\\/script'));
if (template.split('/* MODELS */').length !== 2) throw new Error('需要一个数据插入点。');
await writeFile(skill + '/assets/viewer.html', template);
for (const name of ['plate.mjs', 'poster.mjs', 'cad-steps.mjs']) {
    const notice = template.split('<!--')[1].split('-->')[0];
    const code = await compile('scripts/' + name, 'node');
    await writeFile(skill + '/scripts/' + name, '/*' + notice + '*/\n' + code);
}
