const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const file = path.join(__dirname, '../src/Jellyfin.Plugin.ThumbnailComposer/Web/thumbnailcomposer.js');
const source = fs.readFileSync(file, 'utf8').replace(/\}\)\(\);\s*$/, `
globalThis.composerTest = { draw, save, logoSize, getItemId, closeImageEditor, clamp, imageUrl, loadJellyfinImage, remoteArtworkUrl };
})();`);

function setup() {
    const context = {
        document: { readyState: 'loading', addEventListener() {} },
        window: { location: { hash: '', search: '' } },
        File: class { constructor(parts, name, options) { this.parts = parts; this.name = name; this.type = options.type; } },
        setTimeout,
        clearTimeout,
        console
    };
    vm.runInNewContext(source, context, { filename: file });
    return { api: context.composerTest, context };
}

test('composition covers the 16:9 canvas and keeps the logo within its bounds', () => {
    const { api } = setup();
    const calls = [];
    const canvas = { getContext() { return {
        clearRect(...args) { calls.push(['clear', ...args]); },
        fillRect(...args) { calls.push(['fill', ...args]); },
        drawImage(...args) { calls.push(['image', ...args]); }
    }; } };
    const state = {
        canvas,
        background: { image: { naturalWidth: 1000, naturalHeight: 1000 } },
        logo: { image: { naturalWidth: 800, naturalHeight: 200 } },
        x: 2, y: -1, scale: 0.5,
        busy: false, save: { disabled: true }
    };
    api.draw(state);
    assert.deepEqual(calls[0], ['clear', 0, 0, 1920, 1080]);
    assert.deepEqual(calls[2].slice(2), [0, -420, 1920, 1920]);
    assert.equal(calls[3][4], 960);
    assert.equal(calls[3][5], 240);
    assert.equal(state.x, 0.75);
    assert.equal(state.y, 240 / 1080 / 2);
    assert.equal(state.save.disabled, false);
});

test('saving uploads a JPEG as Jellyfin Thumb for the current item', async () => {
    const { api } = setup();
    let uploaded;
    const state = {
        itemId: 'item-123',
        apiClient: { uploadItemImage(...args) { uploaded = args; return Promise.resolve(); } },
        background: { image: {} }, logo: { image: {} },
        canvas: { toBlob(callback, type, quality) {
            assert.equal(type, 'image/jpeg');
            assert.equal(quality, 0.92);
            callback({ bytes: 'jpeg' });
        }, getContext() { return { clearRect() {}, fillRect() {}, drawImage() {} }; } },
        save: { disabled: false }, status: { textContent: '' },
        busy: false, closed: false, x: 0.5, y: 0.5, scale: 0.5
    };
    state.background.image.naturalWidth = 1920;
    state.background.image.naturalHeight = 1080;
    state.logo.image.naturalWidth = 200;
    state.logo.image.naturalHeight = 100;
    api.save(state);
    await new Promise(setImmediate);
    assert.equal(uploaded[0], 'item-123');
    assert.equal(uploaded[1], 'Thumb');
    assert.equal(uploaded[2].name, 'thumbnail.jpg');
    assert.equal(uploaded[2].type, 'image/jpeg');
    assert.match(state.status.textContent, /Thumbnail saved/);
});

test('image editor item ID comes from Jellyfin image cards', () => {
    const { api, context } = setup();
    const editor = { querySelector() { return { dataset: { id: 'real-item-id' } }; } };
    context.window.location.hash = '#/details?id=other-id';
    assert.equal(api.getItemId(editor), 'real-item-id');
});

test('opening the composer closes Jellyfin’s image editor first', async () => {
    const { api } = setup();
    let closed = false;
    let onClose;
    const editor = {
        addEventListener(name, callback) { assert.equal(name, 'close'); onClose = callback; },
        querySelector(selector) {
            assert.equal(selector, '.btnCancel');
            return { click() { closed = true; onClose(); } };
        }
    };
    await api.closeImageEditor(editor);
    assert.equal(closed, true);
});

test('provider artwork is fetched through the authenticated Jellyfin route before canvas use', async () => {
    const { api, context } = setup();
    const requests = [];
    const apiClient = {
        accessToken: () => 'test-token',
        getUrl: route => 'https://jellyfin.example/' + route
    };
    const providerUrl = 'https://image.tmdb.org/t/p/original/a.png';
    const proxyUrl = api.remoteArtworkUrl(apiClient, 'item-123', 'logo', providerUrl);
    assert.equal(proxyUrl, 'https://jellyfin.example/ThumbnailComposer/Artwork?itemId=item-123&type=Logo&imageUrl=' + encodeURIComponent(providerUrl));
    context.fetch = (url, options) => {
        requests.push({ url, options });
        return Promise.resolve({ ok: true, blob: () => Promise.resolve({ type: 'image/png' }) });
    };
    context.URL = {
        createObjectURL: () => 'blob:test-image',
        revokeObjectURL: url => requests.push({ revoked: url })
    };
    context.Image = class {
        naturalWidth = 1920;
        naturalHeight = 1080;
        set src(value) { this.loadedFrom = value; this.onload(); }
    };
    const image = await api.loadJellyfinImage(apiClient, proxyUrl);
    assert.equal(requests[0].url, proxyUrl);
    assert.equal(requests[0].options.headers.Authorization, 'MediaBrowser Token="test-token"');
    assert.equal(image.loadedFrom, 'blob:test-image');
    assert.equal(requests[1].revoked, 'blob:test-image');
});
