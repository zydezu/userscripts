// ==UserScript==
// @name         Youtube Frame Capture
// @namespace    https://github.com/stroncis
// @version      0.3
// @description  Captures current frame of the video and lets to disable any UI elements that overlay video.
// @author       Martynas Shnaresys
// @match        https://*.youtube.com/*
// @icon         https://www.google.com/s2/favicons?domain=youtube.com
// @run-at       document-start
// @grant        GM_setClipboard
// @grant        unsafeWindow
// @license      MIT
// @downloadURL  https://raw.githubusercontent.com/zydezu/userscripts/main/YouTube/Youtube%20Frame%20Capture.user.js
// @updateURL    https://raw.githubusercontent.com/zydezu/userscripts/main/YouTube/Youtube%20Frame%20Capture.user.js
// ==/UserScript==

const metaData = {
    id: '',
    title: '',
    duration: '',
    href: '',
    short_url: '',
    thumbnail: {},
    seekingByScript: false, // Flag to prevent URL change detection when time overlay is clicked
};

/**
 * Gets element text value
 *
 * @param { string | HTMLElement } element Selector or element
 *
 * @returns { string } text value from element
 */
const getElementText = element => {
    if (typeof element === 'string' || element instanceof String) {
        element = document.querySelector(element);
        if (!element) return '';
    }
    const text = element.textContent.trim();
    return text;
};

/**
 * Sets video title from reliable sources that work with YouTube's SPA navigation.
 * Prioritizes sources that update dynamically when navigating between videos.
 */
const setTitle = () => {
    // Method 1: Document title (most reliable for SPA) - format: "(2) Video Title - YouTube"
    const docTitle = document.title;
    if (docTitle && docTitle !== 'YouTube' && docTitle.includes(' - YouTube')) {
        let cleanTitle = docTitle.replace(' - YouTube', '').trim();
        cleanTitle = cleanTitle.replace(/^\(\d+\)\s*/, '');

        if (cleanTitle.length > 0) {
            metaData.title = cleanTitle;
            return;
        }
    }

    // Method 2: Main page title elements (reliable for SPA navigation)
    const mainTitle = document.querySelector(
        'h1.ytd-watch-metadata yt-formatted-string, h1.ytd-videoPrimaryInfoRenderer yt-formatted-string, h1[class*="title"] yt-formatted-string'
    );
    if (mainTitle && mainTitle.textContent && mainTitle.textContent.trim()) {
        metaData.title = mainTitle.textContent.trim();
        return;
    }

    // Method 3: Alternative main title selectors for different YouTube layouts
    const altMainTitle = document.querySelector('#title h1, .ytd-video-primary-info-renderer h1, .watch-main-col h1');
    if (altMainTitle && altMainTitle.textContent && altMainTitle.textContent.trim()) {
        metaData.title = altMainTitle.textContent.trim();
        return;
    }

    // Method 4: Player title link (fallback, unreliable during ads but sometimes available)
    const playerTitle = getElementText('.ytp-title-link');
    if (playerTitle && playerTitle.trim() && !playerTitle.includes('Advertisement')) {
        metaData.title = playerTitle.trim();
        return;
    }

    // Method 5: Last resort - any reasonable h1 element
    const fallbackTitle = document.querySelector('h1');
    if (
        fallbackTitle &&
        fallbackTitle.textContent &&
        fallbackTitle.textContent.trim() &&
        !fallbackTitle.textContent.includes('YouTube') &&
        fallbackTitle.textContent.length > 3
    ) {
        metaData.title = fallbackTitle.textContent.trim();
        return;
    }

    console.warn('#YtGr4 Could not determine video title from any source');
};

/**
 * Sets video duration time.
 */
const setDuration = () => {
    metaData.duration = getElementText('.ytp-time-duration');
};

/**
 * Changes time duration string format
 *
 * @param { string } duration Duration string 01:03:00:12
 *
 * @returns { string } New duration string 1d 3h 12s
 */
const formatDurationTime = duration => {
    if (!duration) return '';
    const split = duration.split(':');
    if (!split || !split.length) return null;
    const reversed = [...split].reverse();
    const timeNotations = ['s', 'm', 'h', 'd'];
    const notated = reversed.map((val, idx) => (parseInt(val) ? `${parseInt(val)}${timeNotations[idx]}` : ''));
    const strippedZeroes = notated.filter(Boolean);
    const timeString = strippedZeroes.reverse().join(' ');
    return timeString;
};

/**
 * Checking for an error message container. If any - return message.
 * @returns {string} Error message or empty string
 */
const checkForError = () => {
    const errorMessage = document.getElementById('reason');
    if (errorMessage) return errorMessage.textContent;
    return '';
};

/**
 * Copying formatted video url to clipboard
 * [title] | [duration] | [short_url]
 */
const copyVideoLink = () => {
    if (!metaData.short_url) {
        alert('URL is missing, cannot copy.');
        return;
    }
    const error = checkForError();
    if (!metaData.title) setTitle(); // In case, if  mutation observer misses
    const duration = formatDurationTime(metaData.duration);
    if (!metaData.title && !duration && error) {
        alert(`Cannot copy, Youtube error: ${error}`);
        return;
    }

    const message = `${metaData.title} | ${duration} | ${metaData.short_url}`;
    navigator.clipboard.writeText(message).then(
        () => {
            console.log(`#YtGr4 Link copied: ${message}`);
        },
        e => {
            console.warn('#YtGr4 Link copy failed', e);
        }
    );
};

/**
 * Fetches default thumbnail for current video.
 *
 * @param {number | undefined} attempt Number of attempts
 *
 * @returns {Promise<HTMLImageElement>} image element with default Youtube thumbnail
 */
const setDefaultThumbnail = async (attempt = 0) => {
    const urls = [
        `https://i3.ytimg.com/vi/${metaData.id}/maxresdefault.jpg`,
        `https://i3.ytimg.com/vi/${metaData.id}/0.jpg`,
        `https://i.ytimg.com/vi/${metaData.id}/hqdefault.jpg`,
    ];
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = urls[attempt];
    await image.decode();
    if (attempt === urls.length - 1) return image; // returns default YT error 404 image
    if (image.width === 120) return await setDefaultThumbnail(attempt + 1);
    metaData.thumbnail = image;
    return null;
};

/**
 * Composes short url for video
 *
 * @param { string } id Video id
 *
 * @returns { string } short video url
 */
const setShortUrl = id => {
    const shortUrl = `https://youtu.be/${id}`;
    metaData.short_url = shortUrl;
};

/**
 * Parses query parameters from a URL and returns them as an object.
 *
 * @param {string} url The URL containing query parameters.
 *
 * @returns {object} An object containing all the query parameters.
 */
const parseQueryParams = url => Object.fromEntries(new URL(url).searchParams);

/**
 * Extracts YT video id.
 *
 * @param {string} url Youtube video url
 *
 * @returns {string} Youtube video id
 */
const setVideoId = url => {
    const params = parseQueryParams(url);
    const id = params.v;
    if (!id) console.warn(`#YtGr4 No video id found for "${url}"`);
    metaData.id = id;
};

/**
 * Updates url, short url, video id and thumbnail globals
 */
const updateIdUrlsThumbnail = async () => {
    metaData.href = location.href;
    setDuration();
    setTitle();
    setVideoId(metaData.href);
    setShortUrl(metaData.id);
    await setDefaultThumbnail();
};

/**
 * Toggles Youtube video control and vignette visibility.
 *
 * @param { boolean } restore - if true, UI elements visibility is restored
 */
const toggleUIVisibility = restore => {
    const singleIdentificators = [
        '.ytp-gradient-top',
        '.ytp-gradient-bottom',
        '.ytp-chrome-top',
        '.ytp-chrome-bottom',
        '.ytp-ce-channel.ytp-ce-top-left-quad',
        '.ytp-ce-channel.ytp-ce-top-right-quad',
        '.ytp-ce-channel.ytp-ce-bottom-left-quad',
        '.ytp-ce-channel.ytp-ce-bottom-right-quad',
        '.ytp-ce-video.ytp-ce-top-left-quad',
        '.ytp-ce-video.ytp-ce-top-right-quad',
        '.ytp-ce-video.ytp-ce-bottom-left-quad',
        '.ytp-ce-video.ytp-ce-bottom-right-quad',
        '.ytp-iv-player-content',
        '.iv-branding',
        '.ytp-ce-playlist',
        '.html5-endscreen',
        '.ytp-paid-content-overlay',
    ];
    // const multipleIdentificators = ['.ytp-ce-element'];
    const elements = singleIdentificators.map(id => document.querySelector(`${id}`));
    const invisible = elements[0].style.display;
    const state = invisible || restore ? '' : 'none';
    elements.forEach(element => {
        element ? (element.style.display = state) : '';
    });
};

/**
 * Destroys the strip.
 * YEPP 👉 ☠ 👉 ⚰ 👉 🕊
 * no worries, we, stardust children, are testament of things reborn
 */
const destroyStrip = () => {
    const screenshotStrip = document.querySelector('#screenshot-strip');
    if (!screenshotStrip) return null;
    screenshotStrip.remove();
};

/**
 * Destroy the strip on url change (SPA specific), restore UI visibility, preload new thumbnail.
 * Prevents from transfering captured frames to a "new" video container.
 */
const onUrlChange = () => {
    destroyStrip();
    toggleUIVisibility(true);
    updateIdUrlsThumbnail();
};

/**
 * @typedef {Object} CanvasData
 * @property {HTMLImageElement | VideoFrame} image image data
 * @property {number} width Width of window
 * @property {number} height Height of window
 */

/**
 * Creates canvas element.
 *
 * @param {CanvasData} data Accepts object with image data, width and height
 *
 * @returns { HTMLCanvasElement }
 */
const getCanvas = data => {
    const { image, width, height } = data;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = width; // || image.naturalWidth || image.width;
    canvas.height = height; // || image.naturalHeight || image.height;
    ctx.drawImage(image, 0, 0, width, height);

    return canvas;
};

/**
 * @typedef {Object} CanvasImage
 * @property {Canvas} frame.canvas image with frame data
 * @property {number} frame.width Width of window
 * @property {number} frame.height Height of window
 * @property {number} frame.time Frame position represented in seconds with fractions of seconds
 */

/**
 * Creates object with canvas image, width, height and time.
 *
 * @param {Video} image HTML5 video element to grab the image frame from
 * @param {boolean | undefined} isResized if true, frame is resized to DOM element's dimensions
 *
 * @returns {CanvasImage} Frame data with it's meta
 */
const getImageCanvasWithMeta = (image, width, height, time) => {
    const canvas = getCanvas({ image, width, height });

    return {
        canvas,
        width,
        height,
        time: time || 0,
    };
};

/**
 * Captures a image frame from the provided video element.
 *
 * @param {Video} videoStream HTML5 video element to grab the image frame from
 * @param {boolean | undefined} isResized if true, frame is resized to DOM element's dimensions
 *
 * @returns {CanvasImage} Frame data with it's meta
 */
const captureFrame = (videoStream, isResized) => {
    const { videoWidth, videoHeight, clientWidth, currentTime: time } = videoStream;
    const getResizedHeight = () => Math.round((videoHeight * clientWidth) / videoWidth);
    const width = isResized ? clientWidth : videoWidth;
    const height = isResized ? getResizedHeight() : videoHeight;
    const canvasFrame = getImageCanvasWithMeta(videoStream, width, height, time);
    return canvasFrame;
};

/**
 * Converts seconds into hh:mm:ss format
 *
 * @param {number} seconds interval expressed in seconds
 *
 * @returns {string} formatted time
 */
const hoursMinutesSeconds = seconds => {
    return [3600, 60]
        .reduceRight(
            (p, b) => r => [Math.floor(r / b)].concat(p(r % b)),
            r => [r]
        )(seconds)
        .map(a => a.toString().padStart(2, '0'))
        .join(':');
};

/**
 * Generates HTML element's id attribute value.
 * HTML5 only and does not check for dublicate ids.
 *
 * @param {number} idLength Id string length
 * @param {string} charSet Custom character set to generate id string from
 *
 * @returns {string} id for element
 */
const generateElementId = (idLength, charSet) => {
    const chars = charSet || 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_☺';
    const selectChar = () => chars.charAt(~~(Math.random() * chars.length));
    const id = Array(idLength)
        .fill(0)
        .map(() => selectChar())
        .join('');
    return id;
};

/**
 * Changes opacity of the saved screenshot in strip.
 * Removes attributes from the element to prevent from being selected directly.
 **/
const updateContainerAfterSave = linkElement => {
    linkElement.removeAttribute('href');
    linkElement.removeAttribute('download');

    const imageContainer = linkElement.offsetParent;
    imageContainer.saved = true;
    imageContainer.style.opacity = '0.5';
};

/**
 * Gets a screenshot image name from the video title.
 *
 * @param {EventTarget} element Clicked element
 * @return {string} File name
 **/
const getImageName = element => {
    if (!metaData.title) setTitle(); // In case, if  mutation observer misses
    const videoTime = element.getAttribute('frame-time') || '00_00';
    const videoTimeDashed = videoTime.replace(/_/g, '-');
    const videoTitleTextWithTime = `${metaData.title} - ${videoTimeDashed}`;
    const videoTitleTextWithTimeNoSpaces = videoTitleTextWithTime.replace(/\s/g, '_');
    const fileName = `${videoTitleTextWithTimeNoSpaces}.png`;
    return fileName;
};

/**
 * Creates a status overlay element for save feedback.
 *
 * @param {string} message The message to display
 * @param {boolean} isSuccess Whether this is a success or error message
 * @returns {HTMLParagraphElement} Status overlay element
 */
const createStatusOverlay = (message, isSuccess = true) => {
    const overlay = createOverlayTextElement();
    overlay.style.top = '4px';
    overlay.style.left = '50%';
    overlay.style.margin = '0';
    overlay.style.transform = 'translateX(-50%)';
    overlay.style['background-color'] = isSuccess ? 'rgba(22, 163, 74, 0.92)' : 'rgba(220, 38, 38, 0.92)';
    overlay.style.color = '#fff';
    overlay.style.padding = '4px 10px';
    overlay.style['min-height'] = '0';
    overlay.style['border-radius'] = '4px';
    overlay.style['font-size'] = '1rem';
    overlay.style['font-weight'] = '700';
    overlay.style['letter-spacing'] = '0.3px';
    overlay.style['line-height'] = '1.2';
    overlay.style['white-space'] = 'nowrap';
    overlay.style.border = '1px solid rgba(255, 255, 255, 0.18)';
    overlay.style['box-shadow'] = '0 2px 10px rgba(0, 0, 0, 0.45)';
    overlay.style['backdrop-filter'] = 'blur(6px)';
    overlay.style['z-index'] = '1000';
    overlay.style.opacity = '0';
    overlay.style.transition = 'opacity 0.25s ease-in-out';

    const text = document.createTextNode(message);
    overlay.appendChild(text);

    return overlay;
};

/**
 * Shows a fading status message on the image container.
 *
 * @param {HTMLElement} container The container to show the message on
 * @param {string} message The message to display
 * @param {boolean} isSuccess Whether this is a success or error message
 */
const showStatusMessage = (container, message, isSuccess = true) => {
    const statusOverlay = createStatusOverlay(message, isSuccess);
    container.appendChild(statusOverlay);

    setTimeout(() => {
        statusOverlay.style.opacity = '1';
    }, 10);

    setTimeout(() => {
        statusOverlay.style.opacity = '0';
        setTimeout(() => {
            if (statusOverlay.parentNode) {
                statusOverlay.parentNode.removeChild(statusOverlay);
            }
        }, 300);
    }, 3e3);
};

/**
 * Sets the busy state of an icon overlay while an operation is in progress.
 *
 * @param {HTMLElement} overlay Clickable icon overlay
 * @param {boolean} busy Whether the overlay's action is running
 */
const setOverlayBusy = (overlay, busy) => {
    overlay.style.cursor = busy ? 'wait' : 'pointer';
    overlay.style.opacity = busy ? '0.5' : '1';
};

/**
 * Downloads image on click event.
 *
 * @param {Event} event click event
 **/
const saveImageEventHandler = event => {
    event.preventDefault();
    const target = event.currentTarget;
    const linkElement = target.offsetParent;
    const imageContainer = linkElement.offsetParent;

    setOverlayBusy(target, true);

    try {
        const imageElement = linkElement.firstChild.firstChild;
        linkElement.href = imageElement.src;
        const imageFileName = getImageName(target);
        linkElement.download = imageFileName;

        linkElement.click();

        setTimeout(() => {
            updateContainerAfterSave(linkElement);
            setOverlayBusy(target, false);
            showStatusMessage(imageContainer, 'SAVED!', true);
        }, 100);
    } catch (error) {
        console.error('#YtGr4 Save failed:', error);
        setOverlayBusy(target, false);
        showStatusMessage(imageContainer, 'FAILED!', false);
    }
};

/**
 * Removes image from the strip.
 *
 * @param {Event} event - click event
 **/
const removeImageEventHandler = event => {
    event.preventDefault();
    const screenshotStrip = document.querySelector('#screenshot-strip');
    const imageContainer = event.currentTarget.offsetParent.offsetParent;
    const singleScreenshot = screenshotStrip.childElementCount === 1;
    singleScreenshot ? screenshotStrip.remove() : imageContainer.remove();
};

/**
 * @typedef {Object} TextOverlayData
 * @property {boolean | undefined} data.active - if element is active, mouse cursor is changed to 'pointer'
 */

/**
 * Creates overlay text element.
 *
 * @param {TextOverlayData | undefined} data - config options for overlay element
 *
 * @returns { HTMLParagraphElement } Returns empty overlay information element
 */
const createOverlayTextElement = (data = {}) => {
    const { active } = data;
    const element = document.createElement('p');
    element.style.position = 'absolute';
    element.style.margin = '4px';
    element.style.color = 'var(--yt-sys-color-baseline--static-brand-white)';
    element.style['backdrop-filter'] = 'blur(4px)';
    element.style['background-color'] = 'var(--yt-sys-color-baseline--frosted-glass-desktop)';
    element.style.padding = '3px 4px';
    element.style['min-height'] = '12px';
    element.style['border-radius'] = '4px';
    element.style['text-shadow'] = '0px 0px 4px var(--yt-sys-color-baseline--overlay-background-solid)';
    element.style['font-size'] = 'var(--yt-badge-font-size,1.2rem)';
    element.style['font-weight'] = '500';
    element.style['line-height'] = 'var(--yt-badge-line-height-size, 1.2rem)';
    element.style['letter-spacing'] = 'var(--yt-badge-letter-spacing, 0.5px)';
    element.style.cursor = active ? 'pointer' : 'default';
    if (active) {
        element.style.transition = 'background-color 0.2s ease';
        element.addEventListener('mouseenter', () => {
            element.style['background-color'] = 'var(--yt-sys-color-baseline--button-chip-background-hover)';
        });
        element.addEventListener('mouseleave', () => {
            element.style['background-color'] = 'var(--yt-sys-color-baseline--overlay-background-heavy)';
        });
    }
    return element;
};

/**
 * Creates overlay displaying the captured image resolution.
 *
 * @param {number} width frame width
 * @param {number} height frame height
 *
 * @returns {HTMLParagraphElement} Returns resolution overlay element
 */
const createResolutionOverlayElement = (width, height) => {
    const overlay = createOverlayTextElement();
    overlay.style.bottom = '0';
    overlay.style.right = '0';

    const text = document.createTextNode(`${width}x${height}`);
    overlay.appendChild(text);
    return overlay;
};

/**
 * Writes image blob data to clipboard.
 *
 * @param {Blob} blob - something from Playdead's Inside finale
 * @returns {Promise<boolean>} Promise that resolves to true on success, false on failure
 */
const writeBlobToClipboard = async blob => {
    try {
        const clipboardItemInput = new ClipboardItem({ 'image/png': blob });
        await navigator.clipboard.write([clipboardItemInput]);
        console.log('#YtGr4 Image copied.');
        return true;
    } catch (error) {
        console.warn('#YtGr4 Image copy to clipboard failed:', error);
        return false;
    }
};

/**
 * Converts loaded image to a blob.
 *
 * @param {HTMLImageElement} image - image element
 *
 * @returns {Promise<Blob>} binary large object!
 */
const convertImageToBlob = async image => {
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    const canvas = getCanvas({ image, width, height });
    return new Promise(resolve => canvas.toBlob(resolve));
};

/**
 * Creates HTMLImageElement with provided image.
 *
 * @param {string} base64img - image encoded to base64 string
 *
 * @returns {Promise<Image>} - the image element
 */
const createImageElement = base64img => {
    return new Promise(resolve => {
        const image = new Image();
        image.addEventListener('load', () => {
            resolve(image);
        });
        image.addEventListener('error', err => {
            console.error('#YtGr4 Error encountered while handling image:', err);
        });
        image.src = base64img;
    });
};

/**
 * Handles click on image copy overlay.
 *
 * @param {Event} event event triggered by clicking the copy overlay element
 */
const copyImageEventHandler = async event => {
    event.preventDefault();
    const target = event.currentTarget;
    const linkElement = target.offsetParent;
    const imageContainer = linkElement.offsetParent;

    setOverlayBusy(target, true);

    try {
        const targetImageElement = linkElement.firstChild.firstChild;
        const imageBase64Data = targetImageElement.src;
        const newImageElement = await createImageElement(imageBase64Data);
        const blob = await convertImageToBlob(newImageElement);
        const success = await writeBlobToClipboard(blob);

        setOverlayBusy(target, false);
        showCopyResult(imageContainer, success);
    } catch (error) {
        console.error('#YtGr4 Copy operation failed:', error);
        setOverlayBusy(target, false);
        showCopyResult(imageContainer, false);
    }
};

/**
 * Creates an inline SVG icon from shape descriptors.
 * Shapes are created with createElementNS to avoid TrustedHTML sinks.
 *
 * @param {Array<[string, Object]>} shapes SVG tag name and attributes pairs
 *
 * @returns {SVGSVGElement} icon element
 */
const createIconSvg = shapes => {
    const namespace = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(namespace, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('width', '14');
    icon.setAttribute('height', '14');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '2');
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    icon.style.display = 'block';

    shapes.forEach(([tag, attributes]) => {
        const shape = document.createElementNS(namespace, tag);
        Object.entries(attributes).forEach(([name, value]) => shape.setAttribute(name, value));
        icon.appendChild(shape);
    });

    return icon;
};

/**
 * Creates a clickable icon overlay with a tooltip.
 *
 * @param {Array<[string, Object]>} shapes SVG shapes to draw inside the icon
 * @param {string} title Accessible name / hover tooltip
 *
 * @returns {HTMLParagraphElement} Returns icon overlay element
 */
const createIconOverlayElement = (shapes, title) => {
    const overlay = createOverlayTextElement({ active: true });
    overlay.style.transition = 'background-color 0.2s ease, opacity 0.2s ease';
    overlay.title = title;
    overlay.setAttribute('aria-label', title);
    overlay.appendChild(createIconSvg(shapes));
    return overlay;
};

/**
 * Shows a green tick or red cross badge right over the Copy button.
 *
 * @param {HTMLElement} container Captured frame container
 * @param {boolean} success Whether the copy succeeded
 */
const showCopyResult = (container, success) => {
    const copyButton = container.querySelector('[data-action="copy"]');
    if (!copyButton) return;

    container.querySelectorAll('.copy-result').forEach(badge => badge.remove());

    const badge = document.createElement('div');
    badge.className = 'copy-result';
    badge.style.position = 'absolute';
    badge.style.top = copyButton.style.top;
    badge.style.right = copyButton.style.right;
    badge.style.margin = '4px';
    badge.style.width = '22px';
    badge.style.height = '20px';
    badge.style.display = 'flex';
    badge.style['align-items'] = 'center';
    badge.style['justify-content'] = 'center';
    badge.style['border-radius'] = '4px';
    badge.style['background-color'] = success ? '#16a34a' : '#dc2626';
    badge.style.color = '#fff';
    badge.style['box-shadow'] = '0 1px 6px rgba(0, 0, 0, 0.5)';
    badge.style['pointer-events'] = 'none';
    badge.style['z-index'] = '1000';
    badge.style.opacity = '0';
    badge.style.transition = 'opacity 0.2s ease-in-out';
    badge.title = success ? 'Copied!' : 'Failed to copy';
    badge.setAttribute('aria-label', badge.title);

    const shapes = success
        ? [['polyline', { points: '20 6 9 17 4 12' }]]
        : [
            ['line', { x1: 18, y1: 6, x2: 6, y2: 18 }],
            ['line', { x1: 6, y1: 6, x2: 18, y2: 18 }],
        ];
    badge.appendChild(createIconSvg(shapes));
    container.appendChild(badge);

    setTimeout(() => {
        badge.style.opacity = '1';
    }, 10);

    setTimeout(() => {
        badge.style.opacity = '0';
        setTimeout(() => badge.remove(), 250);
    }, 2e3);
};

/**
 * Creates screenshot COPY overlay.
 *
 * @returns {HTMLParagraphElement} Returns copy overlay element
 **/
const createCopyOverlayElement = () => {
    const overlay = createIconOverlayElement(
        [
            ['rect', { x: 9, y: 9, width: 13, height: 13, rx: 2, ry: 2 }],
            ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }],
        ],
        'Copy image'
    );
    overlay.style.top = '0';
    overlay.style.right = '0';
    overlay.setAttribute('data-action', 'copy');

    overlay.addEventListener('click', copyImageEventHandler, false);

    return overlay;
};

/**
 * Creates screenshot SAVE overlay.
 *
 * @param {number} time frame time location in video
 *
 * @returns {HTMLParagraphElement} Returns save overlay element
 */
const createSaveOverlayElement = time => {
    const overlay = createIconOverlayElement(
        [
            ['path', { d: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' }],
            ['polyline', { points: '17 21 17 13 7 13 7 21' }],
            ['polyline', { points: '7 3 7 8 15 8' }],
        ],
        'Save image'
    );
    overlay.style.top = '24px'; // below the copy icon
    overlay.style.right = '0';

    const currentVideoTime = hoursMinutesSeconds(Math.trunc(time));
    const timeString = currentVideoTime.split(':').join('_');
    overlay.setAttribute('frame-time', timeString);
    overlay.addEventListener('click', saveImageEventHandler, false);

    return overlay;
};

/**
 * Creates screenshot REMOVE overlay.
 *
 * @returns {HTMLParagraphElement} overlay element to remove frame from strip
 **/
const createRemoveOverlayElement = () => {
    const overlay = createIconOverlayElement(
        [
            ['polyline', { points: '3 6 5 6 21 6' }],
            ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
            ['line', { x1: 10, y1: 11, x2: 10, y2: 17 }],
            ['line', { x1: 14, y1: 11, x2: 14, y2: 17 }],
        ],
        'Remove frame'
    );
    overlay.style.top = '0';
    overlay.style.left = '0';

    overlay.addEventListener('click', removeImageEventHandler, false);

    return overlay;
};

/**
 * Waits for an element in DOM.
 * Could be done without blocking, though i see no reason for a single purpose script.
 */
const waitForElement = selector => {
    return new Promise(resolve => {
        if (document.querySelector(selector)) {
            return resolve(document.querySelector(selector));
        }

        const observer = new MutationObserver(() => {
            if (document.querySelector(selector)) {
                resolve(document.querySelector(selector));
                observer.disconnect();
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true,
        });

        return null;
    });
};

/**
 * Creates screenshot image container.
 *
 * @param {number} time - time of the frame
 *
 * @returns {HTMLDivElement} Returns div image container
 **/
const createImageContainer = time => {
    const element = document.createElement('div');
    element.style.display = 'inline-block';
    element.style.position = 'relative';
    element.style['margin-right'] = '8px';
    element.style.height = '78.75px';
    element.style.width = '140px';
    element.style.opacity = '0.8';
    element.id = `screenshot-${generateElementId(6)}-${time}`;

    return element;
};

/**
 * Creates screenshot image wrapper link element.
 *
 * @returns {HTMLAnchorElement} empty frame link element
 **/
const createActiveLink = () => {
    const element = document.createElement('a');
    element.style.position = 'absolute';
    element.style.top = '0';
    element.style.right = '0';
    element.style.bottom = '0';
    element.style.left = '0';
    element.style.height = '100%';
    element.style['margin-left'] = 'auto';
    element.style['margin-right'] = 'auto';
    element.style.overflow = 'hidden';
    element.style.display = 'block';
    element.style['border-radius'] = '8px';
    return element;
};

/**
 * Converts canvas image into base64 string.
 *
 * @param {HTMLCanvasElement} canvas Canvas element
 *
 * @returns {string} Canvas converted to base64 image string
 */
const getImageBase64 = canvas => canvas.toDataURL('image/png'); // dataURL.replace(/^data:image\/?[A-z]*;base64,/);

/**
 * Creates captured frame image element.
 *
 * @param {HTMLCanvasElement} canvas Canvas element
 *
 * @returns {HTMLImageElement} Image loaded with base64 encoded data
 */
const getImageElement = canvas => {
    const element = document.createElement('img');
    element.style.display = 'block';
    element.style['margin-right'] = '4px';
    element.style.cursor = 'default';
    element.src = getImageBase64(canvas);
    element.alt = 'Captured frame';
    element.width = '140';

    return element;
};

/**
 * Creates empty image holding element.
 *
 * @returns {HTMLDivElement} image holder element
 */
const createImageHolder = () => {
    const element = document.createElement('div');
    element['background-color'] = 'transparent';
    element.display = 'block';
    element.position = 'absolute';
    return element;
};

/**
 * Creates element with captured frame overlays.
 *
 * @param {number} time captured frame time position
 * @param {number} width captured frame width
 * @param {number} height captured frame height
 *
 * @returns {HTMLDivElement}
 */
const createOverlaysHolder = (time, width, height) => {
    const element = document.createElement('div');
    element.appendChild(createResolutionOverlayElement(width, height));
    element.appendChild(createCopyOverlayElement());
    element.appendChild(createSaveOverlayElement(time));
    element.appendChild(createRemoveOverlayElement());
    return element;
};

/**
 * Snatches a frame, converts to base46, wraps it and adds to a strip.
 *
 * @param {CanvasImage} frame frame data with time and image
 */
const addImageToStrip = async frame => {
    const { canvas, width, time, height } = frame;

    const image = getImageElement(canvas);
    const imageHolder = createImageHolder();
    imageHolder.appendChild(image);

    const overlaysHolder = createOverlaysHolder(time, width, height);
    imageHolder.appendChild(overlaysHolder);

    const activeLink = createActiveLink();
    activeLink.appendChild(imageHolder);

    const imageContainer = createImageContainer(time);
    imageContainer.appendChild(activeLink);

    const stripContainer = await waitForElement('#screenshot-strip');
    stripContainer.appendChild(imageContainer);

    // Keep the newest frame in view once the strip scrolls sideways
    const maxScrollLeft = stripContainer.scrollWidth - stripContainer.clientWidth;
    if (maxScrollLeft > 0) stripContainer.scrollLeft = maxScrollLeft;

    return imageContainer;
};

/**
 * Adds screenshots holder strip.
 */
const createScreenshotStrip = () => {
    const screenshotStrip = document.createElement('div');
    screenshotStrip.id = 'screenshot-strip';
    screenshotStrip.style.height = '80px';
    screenshotStrip.style['overflow-y'] = 'hidden';
    screenshotStrip.style['overflow-x'] = 'none';
    screenshotStrip.style['white-space'] = 'nowrap';
    screenshotStrip.style['margin-top'] = 'var(--ytd-margin-4x)';
    const targetElement = document.querySelector('#primary-inner div#player');
    targetElement.after(screenshotStrip);
};

/**
 * Adds default video thumbnail to a strip
 */
const addDefaultThumbnail = async () => {
    const width = metaData.thumbnail.width;
    const height = metaData.thumbnail.height;
    const canvas = getCanvas({ image: metaData.thumbnail, width, height });
    addImageToStrip({ canvas, width, height, time: 0 });
};

/**
 * Initiates video screenshots strip.
 */
const initScreenshotStrip = async () => {
    createScreenshotStrip();
    await addDefaultThumbnail();
    // .catch((e) => {
    //     console.error('#YtGr4 addDefaultThumbnail err:', e.message);
    // });
};

/**
 * Invokes the captureFrame and sends the canvas element with a frame for attachment to the strip.
 *
 * @param {boolean | undefined} isResized if true, frame is resized to DOM element's dimensions
 */
const getScreenshotImage = async isResized => {
    const videoStream = [...document.querySelectorAll('.video-stream')].find(v => v.videoWidth > 0);
    const frame = captureFrame(videoStream, isResized);
    if (!frame.width) {
        console.log('#YtGr4 Cannot access frame, possibly video not loaded. OVERLAY NOW!');
        return null;
    }

    const screenshotStripExists = document.querySelector('#screenshot-strip');
    if (!screenshotStripExists) await initScreenshotStrip();
    const imageContainer = await addImageToStrip(frame);

    // auto-copy to clipboard, retrying up to 3 times
    const blob = await new Promise(resolve => frame.canvas.toBlob(resolve));
    let success = false;
    for (let attempt = 0; attempt < 3 && !success; attempt++) {
        success = await writeBlobToClipboard(blob);
    }

    // Always show the COPY success/fail badge over the copy button, including for auto-copy
    showCopyResult(imageContainer, success);

    return null;
};

/**
 * Validates video player url
 */
const isWatchUrl = () => location.href.includes('/watch?');

/**
 * Checks if user is in input fields
 */
const isInInputField = () => {
    const searchInputField = document.querySelector('input#search');
    const commentInputField = document.querySelector('div#contenteditable-root');
    const isInSearchField = searchInputField === document.activeElement;
    const isInCommentField = commentInputField === document.activeElement;
    return isInSearchField || isInCommentField;
};

/**
 * Keypress handler.
 * Key '[' grabs full frame.
 * Key ']' grabs actual frame size.
 * Key 'p' or 'P' toggles video controls visibility.
 * Key 'Quote' copies video title, duration and url.
 * Keypresses ignored if focused to input fields.
 */
const logKey = e => {
    if (!isWatchUrl() || !metaData.href) return null;
    if (isInInputField()) return null;
    if (e.key === 'p' || e.key === 'P') toggleUIVisibility();
    if (e.key === '[') getScreenshotImage();
    if (e.key === ']') getScreenshotImage(true);
    if (e.key === "'") copyVideoLink();
    if (e.key === 'u' || e.key === 'U') consoleGlobals();
    return null;
};

/**
 * Looks for mutations in title and duration elements
 * If found - updates script globals
 *
 * @param { MutationRecord[] } mutations Mutation list from observer
 */
const updateTitleDuration = mutations => {
    mutations.forEach(mutant => {
        const { target, addedNodes } = mutant;

        const hasAddedNode = addedNodes.length;
        if (!hasAddedNode) return null;

        // Check for document title changes (most reliable for SPA)
        if (target === document.head || target.tagName === 'TITLE') {
            setTitle();
            return null;
        }

        // Check for main content title changes (primary method for SPA)
        if (
            target.classList &&
            (target.classList.contains('ytd-watch-metadata') ||
                target.classList.contains('ytd-videoPrimaryInfoRenderer') ||
                (target.querySelector &&
                    (target.querySelector('h1.ytd-watch-metadata') ||
                        target.querySelector('h1.ytd-videoPrimaryInfoRenderer') ||
                        target.querySelector('#title h1'))))
        ) {
            setTitle();
            return null;
        }

        // Duration tracking (reliable)
        const hasDurationClass = target.classList && target.classList.contains('ytp-time-duration');
        if (hasDurationClass) metaData.duration = getElementText(target);

        const durationChild = target.querySelector && target.querySelector('.ytp-time-duration');
        if (durationChild) metaData.duration = getElementText(durationChild);

        // Legacy title tracking (fallback only, unreliable during ads)
        const hasTitleClass = target.classList && target.classList.contains('ytp-title-link');
        if (hasTitleClass && !metaData.title) setTitle(); // Only use if no title found yet

        const titleChild = target.querySelector && target.querySelector('.ytp-title-link');
        if (titleChild && !metaData.title) setTitle(); // Only use if no title found yet

        return null;
    });
};

/**
 * Mutation observer callback
 *
 * @param { MutationRecord[] } mutations Mutation list from observer
 */
const doAfterMutation = mutations => {
    // Ignoring all Youtube urls if they aren't watch page
    if (!isWatchUrl()) return null;

    // First startup
    if (!metaData.href) updateIdUrlsThumbnail();

    // URL changed - but ignore if user clicked on a timestamp overlay
    if (metaData.href !== location.href && !metaData.seekingByScript) {
        onUrlChange();
    } else if (metaData.seekingByScript) {
        // Update the stored href without destroying the strip
        metaData.href = location.href;
        metaData.seekingByScript = false;
    }

    updateTitleDuration(mutations);
};

/**
 * Starts mutations observer
 */
const startDOMObserver = () => {
    const observer = new MutationObserver(doAfterMutation);
    const config = { childList: true, subtree: true };
    observer.observe(document, config);
};

(() => {
    'use strict';
    startDOMObserver();
    document.addEventListener('keydown', logKey);
})();

function consoleGlobals() {
    console.log('#YtGr4 globals:', metaData);
}
