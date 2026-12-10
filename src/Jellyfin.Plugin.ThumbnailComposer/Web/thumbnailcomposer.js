/* Thumbnail Composer, injected into Jellyfin Web by File Transformation. */
(function () {
    'use strict';

    var WIDTH = 1920;
    var HEIGHT = 1080;
    var observer;
    var scheduled = false;

    function text(tag, className, value) {
        var element = document.createElement(tag);
        if (className) element.className = className;
        element.textContent = value;
        return element;
    }

    function option(value, label) {
        var element = document.createElement('option');
        element.value = value;
        element.textContent = label;
        return element;
    }

    function getItemId(editor) {
        var card = editor.querySelector('.imageEditorCard[data-id]');
        if (card) return card.dataset.id;
        var match = (window.location.hash + window.location.search).match(/[?&]id=([a-f0-9-]{32,36})/i);
        return match ? match[1] : null;
    }

    function findEditor() {
        var dialogs = document.querySelectorAll('.formDialog');
        for (var index = dialogs.length - 1; index >= 0; index--) {
            if (dialogs[index].querySelector('#imagesContainer #images') && dialogs[index].querySelector('#backdrops')) {
                return dialogs[index];
            }
        }
        return null;
    }

    function attachButton() {
        var editor = findEditor();
        if (!editor || editor.querySelector('.tc-open')) return;
        var heading = editor.querySelector('#imagesContainer .imageEditor-buttons');
        if (!heading) return;
        var button = text('button', 'tc-open', 'Compose thumbnail');
        button.type = 'button';
        button.addEventListener('click', function () { openComposer(editor); });
        heading.appendChild(button);
    }

    function scheduleAttach() {
        if (scheduled) return;
        scheduled = true;
        setTimeout(function () { scheduled = false; attachButton(); }, 80);
    }

    function imageUrl(apiClient, itemId, info) {
        return apiClient.getScaledImageUrl(itemId, {
            type: info.ImageType,
            index: info.ImageIndex == null ? 0 : info.ImageIndex,
            maxWidth: 2400,
            quality: 100
        });
    }

    function loadImage(url, isExternal) {
        return new Promise(function (resolve, reject) {
            var image = new Image();
            if (isExternal) image.crossOrigin = 'anonymous';
            image.onload = function () {
                if (!image.naturalWidth || !image.naturalHeight) reject(new Error('The image is empty.'));
                else resolve(image);
            };
            image.onerror = function () { reject(new Error('The image could not be loaded.')); };
            image.src = url;
        });
    }

    function loadJellyfinImage(apiClient, url) {
        return fetch(url, {
            headers: { Authorization: 'MediaBrowser Token="' + apiClient.accessToken() + '"' }
        }).then(function (response) {
            if (!response.ok) throw new Error('Jellyfin could not fetch this image (HTTP ' + response.status + ').');
            return response.blob();
        }).then(function (blob) {
            if (!blob.type.startsWith('image/')) throw new Error('The selected artwork is not an image.');
            var objectUrl = URL.createObjectURL(blob);
            return loadImage(objectUrl, false).finally(function () { URL.revokeObjectURL(objectUrl); });
        });
    }

    function remoteArtworkUrl(apiClient, itemId, kind, sourceUrl) {
        var type = kind === 'background' ? 'Backdrop' : 'Logo';
        return apiClient.getUrl('ThumbnailComposer/Artwork') + '?itemId=' + encodeURIComponent(itemId) +
            '&type=' + encodeURIComponent(type) + '&imageUrl=' + encodeURIComponent(sourceUrl);
    }

    function clamp(value, low, high) {
        return Math.max(low, Math.min(high, value));
    }

    function logoSize(state) {
        if (!state.logo.image) return { width: 0, height: 0 };
        var width = WIDTH * state.scale;
        var height = width * state.logo.image.naturalHeight / state.logo.image.naturalWidth;
        if (height > HEIGHT * 0.78) {
            height = HEIGHT * 0.78;
            width = height * state.logo.image.naturalWidth / state.logo.image.naturalHeight;
        }
        return { width: width, height: height };
    }

    function draw(state) {
        var context = state.canvas.getContext('2d');
        context.clearRect(0, 0, WIDTH, HEIGHT);
        context.fillStyle = '#222b3b';
        context.fillRect(0, 0, WIDTH, HEIGHT);
        if (state.background.image) {
            var image = state.background.image;
            var factor = Math.max(WIDTH / image.naturalWidth, HEIGHT / image.naturalHeight);
            var width = image.naturalWidth * factor;
            var height = image.naturalHeight * factor;
            context.drawImage(image, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
        }
        if (state.logo.image) {
            var size = logoSize(state);
            state.x = clamp(state.x, size.width / WIDTH / 2, 1 - size.width / WIDTH / 2);
            state.y = clamp(state.y, size.height / HEIGHT / 2, 1 - size.height / HEIGHT / 2);
            context.drawImage(state.logo.image, state.x * WIDTH - size.width / 2,
                state.y * HEIGHT - size.height / 2, size.width, size.height);
        }
        state.save.disabled = !state.background.image || !state.logo.image || state.busy;
    }

    function makeSourceRow(label, kind, infos, state) {
        var row = text('div', 'tc-source', '');
        var caption = text('label', 'tc-label', label);
        var select = document.createElement('select');
        select.className = 'tc-select';
        select.setAttribute('aria-label', label);
        select.appendChild(option('remote', 'Browse Jellyfin artwork…'));
        infos.forEach(function (info, index) {
            select.appendChild(option('saved:' + index,
                'Saved ' + (kind === 'background' ? 'backdrop ' : 'logo ') + (index + 1) +
                (info.Width && info.Height ? ' · ' + info.Width + ' × ' + info.Height : '')));
        });
        select.appendChild(option('upload', 'Upload image…'));
        select.appendChild(option('url', 'Image URL…'));
        caption.appendChild(select);
        row.appendChild(caption);

        var file = document.createElement('input');
        file.type = 'file';
        file.accept = 'image/*';
        file.className = 'tc-file';
        file.setAttribute('aria-label', 'Upload ' + label.toLowerCase());
        file.hidden = true;
        row.appendChild(file);

        var urlRow = text('div', 'tc-url-row', '');
        urlRow.hidden = true;
        var url = document.createElement('input');
        url.type = 'url';
        url.placeholder = 'https://example.com/image.png';
        url.setAttribute('aria-label', label + ' URL');
        var load = text('button', 'tc-secondary', 'Load URL');
        load.type = 'button';
        urlRow.appendChild(url);
        urlRow.appendChild(load);
        row.appendChild(urlRow);

        var remote = text('div', 'tc-remote', '');
        var remoteStatus = text('p', 'tc-remote-status', '');
        var remoteGrid = text('div', 'tc-remote-grid', '');
        var remotePager = text('div', 'tc-remote-pager', '');
        remote.appendChild(remoteStatus);
        remote.appendChild(remoteGrid);
        remote.appendChild(remotePager);
        row.appendChild(remote);

        var slot = state[kind];
        var generation = 0;
        var remoteRequest = 0;
        var remotePage = 0;
        var remoteLimit = 6;
        function setSource(sourceUrl, sourceKind) {
            var current = ++generation;
            slot.image = null;
            draw(state);
            state.status.textContent = 'Loading ' + label.toLowerCase() + '…';
            var loading = sourceKind === 'remote'
                ? loadJellyfinImage(state.apiClient, remoteArtworkUrl(state.apiClient, state.itemId, kind, sourceUrl))
                : sourceKind === 'saved'
                    ? loadJellyfinImage(state.apiClient, sourceUrl)
                    : loadImage(sourceUrl, sourceKind === 'url');
            loading.then(function (image) {
                if (current !== generation) return;
                slot.image = image;
                state.status.textContent = '';
                draw(state);
            }).catch(function (error) {
                if (current !== generation) return;
                state.status.textContent = error.message + (sourceKind === 'url' ? ' If the image host blocks browser access, download the file and upload it instead.' : '');
                draw(state);
            });
        }
        function change() {
            generation++;
            slot.image = null;
            file.hidden = select.value !== 'upload';
            urlRow.hidden = select.value !== 'url';
            remote.hidden = select.value !== 'remote';
            state.status.textContent = '';
            draw(state);
            if (select.value.indexOf('saved:') === 0) {
                setSource(imageUrl(state.apiClient, state.itemId, infos[Number(select.value.slice(6))]), 'saved');
            } else if (select.value === 'upload' && file.files && file.files[0]) {
                useFile();
            } else if (select.value === 'remote') {
                loadRemotePage(0);
            }
        }
        function loadRemotePage(page) {
            var request = ++remoteRequest;
            remotePage = page;
            remoteStatus.textContent = 'Searching Jellyfin artwork…';
            remoteGrid.replaceChildren();
            remotePager.replaceChildren();
            if (typeof state.apiClient.getAvailableRemoteImages !== 'function') {
                remoteStatus.textContent = 'Jellyfin artwork search is unavailable in this client.';
                return;
            }
            state.apiClient.getAvailableRemoteImages({
                itemId: state.itemId,
                type: kind === 'background' ? 'Backdrop' : 'Logo',
                startIndex: page * remoteLimit,
                limit: remoteLimit,
                IncludeAllLanguages: true
            }).then(function (result) {
                if (request !== remoteRequest || select.value !== 'remote' || state.closed) return;
                var images = result.Images || result.images || [];
                var total = Number(result.TotalRecordCount || result.totalRecordCount || 0);
                remoteStatus.textContent = images.length ? 'Select an image from Jellyfin’s artwork providers.' : 'No artwork found for this item. Try a saved image, upload, or URL.';
                images.forEach(function (info) {
                    var sourceUrl = info.Url || info.url;
                    var parsed;
                    try { parsed = new URL(sourceUrl); } catch (error) { return; }
                    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
                    var card = text('button', 'tc-remote-card', '');
                    card.type = 'button';
                    var preview = document.createElement('img');
                    preview.src = parsed.href;
                    preview.alt = '';
                    preview.loading = 'lazy';
                    card.appendChild(preview);
                    var name = info.ProviderName || info.providerName || 'Jellyfin';
                    card.appendChild(text('span', '', name + (info.Width && info.Height ? ' · ' + info.Width + ' × ' + info.Height : '')));
                    card.addEventListener('click', function () {
                        remoteGrid.querySelectorAll('.tc-remote-card').forEach(function (item) { item.classList.remove('selected'); });
                        card.classList.add('selected');
                        setSource(sourceUrl, 'remote');
                    });
                    remoteGrid.appendChild(card);
                });
                var previous = text('button', 'tc-secondary', 'Previous');
                previous.type = 'button';
                previous.disabled = page === 0;
                previous.addEventListener('click', function () { loadRemotePage(page - 1); });
                var next = text('button', 'tc-secondary', 'Next');
                next.type = 'button';
                next.disabled = total ? (page + 1) * remoteLimit >= total : images.length < remoteLimit;
                next.addEventListener('click', function () { loadRemotePage(page + 1); });
                remotePager.appendChild(previous);
                remotePager.appendChild(text('span', '', total ? (page + 1) + ' / ' + Math.ceil(total / remoteLimit) : 'Page ' + (page + 1)));
                remotePager.appendChild(next);
            }).catch(function (error) {
                if (request !== remoteRequest || state.closed) return;
                remoteStatus.textContent = 'Jellyfin artwork search failed. Try a saved image, upload, or URL.';
                console.error('[Thumbnail Composer]', error);
            });
        }
        function useFile() {
            var picked = file.files && file.files[0];
            if (!picked || !picked.type.startsWith('image/')) {
                state.status.textContent = 'Choose an image file.';
                return;
            }
            if (slot.objectUrl) URL.revokeObjectURL(slot.objectUrl);
            slot.objectUrl = URL.createObjectURL(picked);
            setSource(slot.objectUrl, 'upload');
        }
        function useUrl() {
            var parsed;
            try { parsed = new URL(url.value.trim()); } catch (error) { /* invalid input */ }
            if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
                state.status.textContent = 'Enter a complete HTTP or HTTPS image URL.';
                return;
            }
            setSource(parsed.href, 'url');
        }
        select.addEventListener('change', change);
        file.addEventListener('change', useFile);
        load.addEventListener('click', useUrl);
        url.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') { event.preventDefault(); useUrl(); }
        });
        select.value = 'remote';
        change();
        return row;
    }

    function pointerPosition(event, canvas) {
        var bounds = canvas.getBoundingClientRect();
        return {
            x: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
            y: clamp((event.clientY - bounds.top) / bounds.height, 0, 1)
        };
    }

    function addDrag(state) {
        var dragging = false;
        state.canvas.addEventListener('pointerdown', function (event) {
            if (!state.logo.image) return;
            dragging = true;
            state.canvas.setPointerCapture(event.pointerId);
            var point = pointerPosition(event, state.canvas);
            state.x = point.x;
            state.y = point.y;
            draw(state);
        });
        state.canvas.addEventListener('pointermove', function (event) {
            if (!dragging) return;
            var point = pointerPosition(event, state.canvas);
            state.x = point.x;
            state.y = point.y;
            draw(state);
        });
        ['pointerup', 'pointercancel'].forEach(function (name) {
            state.canvas.addEventListener(name, function () { dragging = false; });
        });
        state.canvas.addEventListener('keydown', function (event) {
            var movement = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[event.key];
            if (!movement || !state.logo.image) return;
            event.preventDefault();
            state.x += movement[0];
            state.y += movement[1];
            draw(state);
        });
    }

    function close(state) {
        state.closed = true;
        ['background', 'logo'].forEach(function (kind) {
            if (state[kind].objectUrl) URL.revokeObjectURL(state[kind].objectUrl);
        });
        state.overlay.remove();
    }

    function save(state) {
        if (state.busy || !state.background.image || !state.logo.image) return;
        state.busy = true;
        state.save.disabled = true;
        state.status.textContent = 'Saving thumbnail…';
        state.canvas.toBlob(function (blob) {
            if (!blob) {
                state.busy = false;
                state.status.textContent = 'The thumbnail could not be generated.';
                draw(state);
                return;
            }
            var file = new File([blob], 'thumbnail.jpg', { type: 'image/jpeg' });
            Promise.resolve(state.apiClient.uploadItemImage(state.itemId, 'Thumb', file)).then(function () {
                if (state.closed) return;
                state.status.textContent = 'Thumbnail saved. Reopen Edit images to see the new Thumb card.';
                state.busy = false;
                draw(state);
                state.save.disabled = true;
            }).catch(function (error) {
                if (state.closed) return;
                state.busy = false;
                state.status.textContent = 'Saving failed. Check image editing permissions and try again.';
                draw(state);
                console.error('[Thumbnail Composer]', error);
            });
        }, 'image/jpeg', 0.92);
    }

    function showComposer(itemId, apiClient, infos) {
        var overlay = text('div', 'tc-overlay', '');
        var dialog = text('section', 'tc-dialog', '');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', 'Compose thumbnail');
        var header = text('header', 'tc-header', '');
        header.appendChild(text('h2', '', 'Compose thumbnail'));
        var closeButton = text('button', 'tc-close', '×');
        closeButton.type = 'button';
        closeButton.setAttribute('aria-label', 'Close composer');
        header.appendChild(closeButton);
        dialog.appendChild(header);

        var canvas = document.createElement('canvas');
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        canvas.className = 'tc-canvas';
        canvas.tabIndex = 0;
        canvas.setAttribute('aria-label', 'Thumbnail preview. Click or drag to move the logo; arrow keys adjust its position.');
        var preview = text('div', 'tc-preview', '');
        preview.appendChild(canvas);
        dialog.appendChild(preview);
        dialog.appendChild(text('p', 'tc-hint', 'Drag or click to position the logo. Arrow keys move it precisely.'));

        var controls = text('div', 'tc-controls', '');
        var state = {
            apiClient: apiClient, itemId: itemId, overlay: overlay, canvas: canvas,
            background: { image: null, objectUrl: null }, logo: { image: null, objectUrl: null },
            x: 0.5, y: 0.74, scale: 0.55, busy: false, closed: false
        };
        state.status = text('p', 'tc-status', '');
        state.status.setAttribute('role', 'status');
        state.save = text('button', 'tc-save', 'Save as thumbnail');
        state.save.type = 'button';
        state.save.disabled = true;
        controls.appendChild(makeSourceRow('Background', 'background', infos.filter(function (info) { return info.ImageType === 'Backdrop'; }), state));
        controls.appendChild(makeSourceRow('Logo', 'logo', infos.filter(function (info) { return info.ImageType === 'Logo'; }), state));
        var sizeLabel = text('label', 'tc-label tc-size', 'Logo size');
        var size = document.createElement('input');
        size.type = 'range';
        size.min = '10';
        size.max = '90';
        size.value = '55';
        size.setAttribute('aria-label', 'Logo width as percentage of thumbnail');
        size.addEventListener('input', function () { state.scale = Number(size.value) / 100; draw(state); });
        sizeLabel.appendChild(size);
        controls.appendChild(sizeLabel);
        dialog.appendChild(controls);

        var footer = text('footer', 'tc-footer', '');
        footer.appendChild(state.status);
        var cancel = text('button', 'tc-secondary', 'Cancel');
        cancel.type = 'button';
        footer.appendChild(cancel);
        footer.appendChild(state.save);
        dialog.appendChild(footer);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        closeButton.addEventListener('click', function () { close(state); });
        cancel.addEventListener('click', function () { close(state); });
        state.save.addEventListener('click', function () { save(state); });
        overlay.addEventListener('click', function (event) { if (event.target === overlay) close(state); });
        overlay.addEventListener('keydown', function (event) { if (event.key === 'Escape') close(state); });
        addDrag(state);
        draw(state);
        closeButton.focus();
    }

    function closeImageEditor(editor) {
        return new Promise(function (resolve) {
            var finished = false;
            var timer = setTimeout(done, 600);
            function done() {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                resolve();
            }
            editor.addEventListener('close', done, { once: true });
            var closeButton = editor.querySelector('.btnCancel');
            if (closeButton) closeButton.click();
            else if (typeof editor.close === 'function') editor.close();
            else done();
        });
    }

    function openComposer(editor) {
        var itemId = getItemId(editor);
        var apiClient = window.ApiClient;
        if (!itemId || !apiClient || typeof apiClient.getItemImageInfos !== 'function') {
            window.alert('Thumbnail Composer could not identify this item. Wait for its images to load and try again.');
            return;
        }
        var button = editor.querySelector('.tc-open');
        if (button) button.disabled = true;
        apiClient.getItemImageInfos(itemId).then(function (infos) {
            return closeImageEditor(editor).then(function () {
                showComposer(itemId, apiClient, infos || []);
            });
        }).catch(function (error) {
            if (button) button.disabled = false;
            console.error('[Thumbnail Composer]', error);
            window.alert('Thumbnail Composer could not load this item’s images.');
        });
    }

    function start() {
        if (observer || !document.body) return;
        observer = new MutationObserver(scheduleAttach);
        observer.observe(document.body, { childList: true, subtree: true });
        attachButton();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
