// Exercise the production Web bundle in a fresh, offline Chromium profile.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function eventually(description, check) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
        const result = await check();
        if (result) return result;
        await delay(100);
    }
    throw new Error(`H5 smoke check failed: ${description}`);
}

async function devTools(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true });
        socket.addEventListener('error', reject, { once: true });
    });
    const pending = new Map();
    let id = 0;
    socket.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        const reply = pending.get(message.id);
        if (!reply) return;
        pending.delete(message.id);
        if (message.error) reply.reject(new Error(message.error.message));
        else reply.resolve(message.result);
    });
    socket.addEventListener('close', () => {
        for (const { reject } of pending.values()) reject(new Error('Chromium DevTools disconnected'));
        pending.clear();
    });
    const call = (method, params) => new Promise((resolve, reject) => {
        pending.set(++id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
        const reply = await call('Runtime.evaluate', { expression, returnByValue: true });
        if (reply.exceptionDetails) {
            throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
        }
        return reply.result.value;
    };
    return { call, evaluate, close: () => socket.close() };
}

async function checkBundle(browser, webDirectory) {
    const { call, evaluate } = browser;
    const index = pathToFileURL(path.join(webDirectory, 'index.html')).href;
    const open = async route => {
        const navigation = await call('Page.navigate', { url: `${index}#${route}` });
        assert(!navigation.errorText, navigation.errorText);
        await eventually(route, () => evaluate(`(() => {
            if (location.hash !== ${JSON.stringify(`#${route}`)}) return false;
            if (typeof getCurrentPages !== 'function') return false;
            const page = getCurrentPages().at(-1);
            return page?.route === ${JSON.stringify(route.slice(1))} && !!page.$vm &&
                !!document.querySelector('uni-page[data-page="${route.slice(1)}"]');
        })()`));
    };
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `
        Object.defineProperty(navigator, 'onLine', { get: () => false });
        localStorage.setItem('token', JSON.stringify({id: 910001, tk: 'h5-smoke-fixture'}));
    ` });

    for (const route of ['/pages/bookcase/index', '/pages/community/message']) {
        await open(route);
        assert(await evaluate(`typeof uni.createSelectorQuery()?.in === 'function'`), 'UniApp selector query is unavailable');
        const indicator = `(() => {
            const element = document.querySelector('.tab .underscore');
            return element?.getBoundingClientRect().width || 0;
        })()`;
        await eventually(`${route} initial tab indicator`, () => evaluate(indicator));
        const initialOffset = await evaluate(`document.querySelector('.tab .underscore').style.marginLeft`);
        await evaluate(`document.querySelectorAll('.tab .items')[1].click(); true`);
        await eventually(`${route} indicator moves on tab selection`, async () => {
            const offset = await evaluate(`document.querySelector('.tab .underscore').style.marginLeft`);
            return offset !== initialOffset && await evaluate(indicator) > 0;
        });
        console.log(`${route} tab indicator passed`);
    }

    await open('/pages/writers/allArticles');
    await eventually('writer catalog component', () => evaluate(`typeof getCurrentPages().at(-1)?.$vm?.refreshBookPart === 'function'`));
    const volumeTitle = 'Smoke test volume';
    await evaluate(`(() => {
        const page = getCurrentPages().at(-1).$vm;
        page.articles = [{article_id: 910002, article_type:'spliter', article_chapter:1, title:${JSON.stringify(volumeTitle)}}];
        page.refreshBookPart(true);
        return true;
    })()`);
    await eventually('visible volume selector', () => evaluate(`document.querySelector('.uni-page-head__title')?.textContent.includes(${JSON.stringify(volumeTitle)})`));
    await evaluate(`getApp().applyTheme('light'); true`);
    const volumeColor = `getComputedStyle(document.querySelector('.uni-page-head__title')).color`;
    assert.equal(await evaluate(volumeColor), 'rgb(0, 0, 0)', 'Volume selector should be black in light mode');
    await evaluate(`getApp().applyTheme('dark'); true`);
    assert.equal(await evaluate(volumeColor), 'rgb(229, 229, 229)', 'Volume selector should use the light text color in dark mode');
    await evaluate(`getApp().applyTheme('light'); true`);
    assert.equal(await evaluate(volumeColor), 'rgb(0, 0, 0)', 'Volume selector should return to black in light mode');
    await eventually('open volume list', () => evaluate(`(() => {
        const page = getCurrentPages().at(-1).$vm;
        if (!page.titleBtn) return false;
        document.querySelector('.uni-page-head__title').click();
        return true;
    })()`));
    await eventually('visible volume options', () => evaluate(`(() => {
        const list = document.querySelector('.bookParts');
        return list?.getBoundingClientRect().height > 0 && list.textContent.includes(${JSON.stringify(volumeTitle)});
    })()`));
    console.log('Writer volume selector and theme colors passed');

    await evaluate(`(uni.switchTab({ url: '/pages/me' }), true)`);
    await eventually('profile tab', () => evaluate(`
        getCurrentPages().at(-1)?.route === 'pages/me' && !!document.querySelector('.me-page')
    `));
    await eventually('profile icons decode from local files', () => evaluate(`(() => {
        const icons = [...document.querySelectorAll('.me-page .box-bd .icon > img, .me-page .service-grid .grid-item > img')];
        return icons.length >= 11 && icons.every(icon => icon.naturalWidth > 0 && icon.currentSrc.startsWith('file:'));
    })()`));
    console.log('Profile icons passed');
}

async function main() {
    assert.equal(typeof WebSocket, 'function', 'Use Node.js 22.4 or newer for H5 smoke checks');
    const webDirectory = path.resolve(process.argv[2]);
    const profile = await mkdtemp(path.join(os.tmpdir(), 'loghome-h5-smoke-'));
    const processHandle = spawn(process.argv[3], [
        '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--disable-background-networking',
        '--disable-component-update', '--host-resolver-rules=MAP * ~NOTFOUND',
        '--allow-file-access-from-files', `--user-data-dir=${profile}`, 'about:blank'
    ], { stdio: 'ignore' });
    let launchError, browser;
    processHandle.on('error', error => { launchError = error; });
    try {
        const target = await eventually('Chromium DevTools startup', async () => {
            if (launchError) throw launchError;
            if (processHandle.exitCode !== null) throw new Error(`Chromium exited with ${processHandle.exitCode}`);
            const contents = await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
            if (!contents) return null;
            const port = Number(contents.split('\n')[0]);
            try {
                const response = await fetch(`http://127.0.0.1:${port}/json/list`);
                return (await response.json()).find(tab => tab.type === 'page');
            } catch (_) { return null; }
        });
        browser = await devTools(target.webSocketDebuggerUrl);
        await checkBundle(browser, webDirectory);
    } finally {
        browser?.close();
        processHandle.kill();
        await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
