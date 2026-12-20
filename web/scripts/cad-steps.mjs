/** 命令行与离线课件的分步文件共用同一生成器。 */
import {readFileSync} from 'node:fs';
import {cadArchive} from '../assets/cad.js';
try {
    const model=JSON.parse(readFileSync(0,'utf8'));
    process.stdout.write(cadArchive(model));
} catch(error) {
    console.error(error.message);
    process.exitCode=1;
}
