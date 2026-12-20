/** 只用文本节点展示图纸、题目、模型等外部文字。 */
export const el = id => document.getElementById(id);

export function element(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
}

export function action(label, handle, css) {
    const button = element('button', label, css);
    button.type = 'button';
    button.addEventListener('click',handle);
    return button;
}

export function download(filename, content, mime = 'application/json') {
    const a = element('a');
    a.href = URL.createObjectURL(new Blob([content],{type:mime}));
    a.download = filename.replace(/[\\/:*?"<>|]/g, '_');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function pressed(root, dataKey, value) {
    for (const b of root.querySelectorAll('button')) {
        if (b.dataset[dataKey] !== undefined) b.setAttribute('aria-pressed', String(b.dataset[dataKey]===String(value)));
    }
}

export function svgNode(tag, attrs, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    if (text !== undefined) node.textContent=text;
    return node;
}
