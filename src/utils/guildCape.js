import catalog from '../data/guildCapeAssets.json';

const none = { id: 'none', label: 'None' };

export const shapes = catalog.shapes;
export const details = [none, ...catalog.details];
export const emblems = [none, ...catalog.emblems];

// Fixed trim tints estimated from the in-game cape examples.
export const trims = [
    { id: 'normal', label: 'Normal' },
    { id: 'bronze', label: 'Bronze', color: '#a35526' },
    { id: 'silver', label: 'Silver', color: '#b9b8c2' },
    { id: 'gold', label: 'Gold', color: '#c7a439' },
    { id: 'blue', label: 'Blue', color: '#244eb4' },
    { id: 'green', label: 'Green', color: '#24985d' },
    { id: 'orange', label: 'Orange', color: '#c66a20' },
    { id: 'pink', label: 'Pink', color: '#a92a61' },
    { id: 'purple', label: 'Purple', color: '#6331a1' },
    { id: 'red', label: 'Red', color: '#b22224' },
    { id: 'obsidian', label: 'Obsidian', color: '#1e1b20' },
];

// Web approximations of the colors in the Guild Emblemer reference screenshot.
export const swatches = [
    '#a70703', '#c45004', '#814204', '#80700c',
    '#226f03', '#085b2c', '#d2ad08', '#008455',
    '#111a9c', '#080e70', '#076ba8', '#620b58',
    '#490e9b', '#8d0b32', '#b4111d', '#262426',
];

export const dyeLightness = { min: 10, neutral: 50, max: 90 };
const maxDyeAdjustment = 0.8;

export function getDyeColor({ swatch, lightness }) {
    const midpoint = dyeLightness.neutral;
    const end = lightness < midpoint ? dyeLightness.min : dyeLightness.max;
    const adjustment = maxDyeAdjustment * (lightness - midpoint) / Math.abs(end - midpoint);
    const target = adjustment < 0 ? 0 : 255;
    const channels = swatch.slice(1).match(/../g).map((hex) => {
        const channel = Number.parseInt(hex, 16);
        const adjusted = Math.round(channel + (target - channel) * Math.abs(adjustment));
        return adjusted.toString(16).padStart(2, '0');
    });
    return '#' + channels.join('');
}

export const defaultDesign = {
    shape: '1',
    detail: '2',
    emblem: '3_Stars_cape_emblem',
    trim: 'gold',
    backgroundColor: { swatch: '#490e9b', lightness: dyeLightness.neutral },
    detailColor: { swatch: '#620b58', lightness: dyeLightness.neutral },
    emblemColor: { swatch: '#d2ad08', lightness: dyeLightness.neutral },
};

export function getCapeFiles({ shape, detail, emblem, trim }, masks) {
    return {
        shape: 'shapes/' + shapes.find(({ id }) => id === shape).file,
        detail: masks.detail || detail === 'none' ? null : 'details/' + details.find(({ id }) => id === detail).file,
        emblem: masks.emblem || emblem === 'none' ? null : 'emblems/' + emblems.find(({ id }) => id === emblem).file,
        trim: trim === 'normal' ? null : 'trims/' + catalog.trims.find(({ id }) => id === shape).file,
    };
}

const imageCache = new Map();

export function loadCapeImage(url) {
    if (!url) return Promise.resolve(null);
    if (!imageCache.has(url)) {
        const image = new Image();
        image.src = url;
        const loading = image.decode().then(() => image).catch((error) => {
            imageCache.delete(url);
            throw error;
        });
        imageCache.set(url, loading);
    }
    return imageCache.get(url);
}

function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

const tintedImages = new WeakMap();

function colorChannels(color) {
    return color.slice(1).match(/../g).map((channel) => Number.parseInt(channel, 16));
}

function shadeTrim(pixels, color) {
    for (let index = 0; index < pixels.length; index += 4) {
        const alpha = pixels[index + 3];
        if (!alpha) continue;

        const brightness = Math.max(pixels[index], pixels[index + 1], pixels[index + 2]);
        // The source alpha carries part of the trim's shading. Use it for tone,
        // and keep partial coverage only for the faint edges of the texture.
        const tone = (brightness * 0.75 + alpha * 0.25) / 255;
        const shade = 0.26 + 0.74 * Math.min(tone / 0.62, 1);
        const highlight = 0.4 * Math.max((tone - 0.62) / 0.38, 0) ** 1.5;
        for (let channel = 0; channel < 3; channel++) {
            const base = color[channel] * shade;
            pixels[index + channel] = base + (242 - base) * highlight;
        }
        pixels[index + 3] = Math.min(255, alpha * 255 / 48);
    }
}

function tintImage(image, color, finish = 'cloth') {
    const cached = tintedImages.get(image);
    if (cached?.color === color && cached.finish === finish) return cached.canvas;

    const canvas = makeCanvas(image.naturalWidth, image.naturalHeight);
    const ctx = canvas.getContext('2d', { willReadFrequently: finish !== 'flat' });
    ctx.drawImage(image, 0, 0);

    if (finish === 'flat') {
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const rgb = colorChannels(color);
        if (finish === 'metal') {
            shadeTrim(pixels.data, rgb);
        } else {
            for (let index = 0; index < pixels.data.length; index += 4) {
                if (!pixels.data[index + 3]) continue;
                if (finish === 'emblem') pixels.data[index + 3] *= 1.6;
                // The wiki textures use red for the dyeable cloth. Retain its brightness variation and alpha.
                const brightness = Math.max(pixels.data[index], pixels.data[index + 1], pixels.data[index + 2]);
                const shade = brightness / 148;
                for (let channel = 0; channel < 3; channel++) {
                    pixels.data[index + channel] = shade <= 1
                        ? rgb[channel] * shade
                        : rgb[channel] + (255 - rgb[channel]) * (shade - 1);
                }
            }
        }
        ctx.putImageData(pixels, 0, 0);
    }

    tintedImages.set(image, { color, finish, canvas });
    return canvas;
}

function drawLayer(ctx, wikiImage, importedImage, color, x, y, width, height, finish) {
    if (importedImage) {
        const scale = Math.min(width / importedImage.naturalWidth, height / importedImage.naturalHeight);
        const w = importedImage.naturalWidth * scale;
        const h = importedImage.naturalHeight * scale;
        const tinted = tintImage(importedImage, color, 'flat');
        ctx.drawImage(tinted, x + (width - w) / 2, y + (height - h) / 2, w, h);
    } else if (wikiImage) {
        ctx.drawImage(tintImage(wikiImage, color, finish), x, y, width, height);
    }
}

export function drawCape(canvas, design, images, masks) {
    const ctx = canvas.getContext('2d');
    const overlays = makeCanvas(128, 256);
    const layers = overlays.getContext('2d');
    const trimColor = trims.find(({ id }) => id === design.trim).color;

    const height = canvas.height * 8 / 9;
    const width = height / 2;
    const x = (canvas.width - width) / 2;
    const y = (canvas.height - height) / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tintImage(images.shape, getDyeColor(design.backgroundColor)), x, y, width, height);

    drawLayer(layers, images.detail, masks.detail?.image, getDyeColor(design.detailColor), 0, 0, 128, 256);
    layers.globalCompositeOperation = 'destination-in';
    layers.drawImage(images.shape, 0, 0);
    ctx.drawImage(overlays, x, y, width, height);

    if (images.trim) ctx.drawImage(tintImage(images.trim, trimColor, 'metal'), x, y, width, height);

    if (images.emblem || masks.emblem) {
        const emblemColor = getDyeColor(design.emblemColor);
        const [red, green, blue] = colorChannels(emblemColor);
        const emblemLightness = 0.2126 * red + 0.7152 * green + 0.0722 * blue;

        layers.clearRect(0, 0, overlays.width, overlays.height);
        layers.globalCompositeOperation = 'source-over';
        layers.save();
        layers.shadowColor = emblemLightness < 110 ? '#fff4daaa' : '#100a1cdd';
        layers.shadowBlur = 2.5;
        drawLayer(layers, images.emblem, masks.emblem?.image, emblemColor, 13, 30, 102, 102, 'emblem');
        layers.restore();
        layers.globalCompositeOperation = 'destination-in';
        layers.drawImage(images.shape, 0, 0);
        ctx.drawImage(overlays, x, y, width, height);
    }
}

