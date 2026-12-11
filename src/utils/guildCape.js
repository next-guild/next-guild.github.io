import catalog from '../data/guildCapeAssets.json';

const none = { id: 'none', label: 'None' };

export const shapes = catalog.shapes;
export const details = [none, ...catalog.details];
export const emblems = [none, ...catalog.emblems];

// Base tints calibrated against the trim images at https://wiki.guildwars.com/wiki/Cape.
export const trims = [
    { id: 'normal', label: 'Normal' },
    { id: 'bronze', label: 'Bronze', color: '#7a3d1a' },
    { id: 'silver', label: 'Silver', color: '#898b8e' },
    { id: 'gold', label: 'Gold', color: '#a98d16' },
    { id: 'blue', label: 'Blue', color: '#15328b' },
    { id: 'green', label: 'Green', color: '#41944e' },
    { id: 'orange', label: 'Orange', color: '#975018' },
    { id: 'pink', label: 'Pink', color: '#841541' },
    { id: 'purple', label: 'Purple', color: '#3e1a58' },
    { id: 'red', label: 'Red', color: '#8e2022' },
    { id: 'obsidian', label: 'Obsidian', color: '#121115' },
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

function smoothCoverage(value, start, end) {
    const coverage = Math.max(0, Math.min(1, (value - start) / (end - start)));
    return coverage ** 2 * (3 - 2 * coverage);
}

function shadeTrim({ data: pixels, width, height }, color, obsidian) {
    const highlightColor = obsidian
        ? [132, 134, 144]
        : color.map((channel) => Math.min(255, channel * 1.18 + 52));
    const highlightStart = obsidian ? 0.53 : 0.62;
    const alphaMap = new Uint8Array(width * height);
    const brightnessMap = new Uint8Array(width * height);
    for (let pixel = 0; pixel < alphaMap.length; pixel++) {
        alphaMap[pixel] = pixels[pixel * 4 + 3];
        brightnessMap[pixel] = pixels[pixel * 4];
    }

    const coverageMap = alphaMap.slice();
    // Close isolated holes using the surrounding trim's coverage and shading.
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const pixel = y * width + x;
            if (alphaMap[pixel] >= 48) continue;

            const left = pixel - 1;
            const right = pixel + 1;
            const top = pixel - width;
            const bottom = pixel + width;
            const innerAlpha = Math.min(alphaMap[left], alphaMap[right], alphaMap[top], alphaMap[bottom]);
            if (innerAlpha < 72) continue;

            coverageMap[pixel] = innerAlpha;
            brightnessMap[pixel] = (brightnessMap[left] + brightnessMap[right] + brightnessMap[top] + brightnessMap[bottom]) / 4;
        }
    }

    for (let index = 0; index < pixels.length; index += 4) {
        const pixel = index / 4;
        const alpha = coverageMap[pixel];
        if (alpha <= 12) {
            pixels[index + 3] = 0;
            continue;
        }

        const x = pixel % width;
        const y = Math.floor(pixel / width);
        const left = x > 0 ? coverageMap[pixel - 1] : 0;
        const right = x < width - 1 ? coverageMap[pixel + 1] : 0;
        const top = y > 0 ? coverageMap[pixel - width] : 0;
        const bottom = y < height - 1 ? coverageMap[pixel + width] : 0;
        const innerAlpha = Math.min(left, right, top, bottom);
        const filledNeighbors = Number(left >= 48) + Number(right >= 48) + Number(top >= 48) + Number(bottom >= 48);
        // Suppress faint fringe pixels and thin wide edges while retaining intact fine strokes.
        const coverage = smoothCoverage(alpha, filledNeighbors <= 1 ? 20 : 12, 58);
        const innerCoverage = Math.min(coverage, smoothCoverage(innerAlpha, 12, 58));
        const opacity = filledNeighbors >= 3 ? 0.45 * coverage + 0.55 * innerCoverage : coverage;
        pixels[index + 3] = 255 * opacity;

        const bevel = (right + bottom - left - top) / 510;
        // The source trim textures store the shading in the red channel.
        const brightness = brightnessMap[pixel];
        // Keep the source shading and use colored highlights along the top-left edges.
        const tone = (brightness * 0.75 + alpha * 0.25) / 255;
        const shade = (0.26 + 0.74 * Math.min(tone / 0.62, 1)) * (1 + 0.16 * Math.min(bevel, 0));
        // Reflect more light from the raised parts of the colored trim.
        const reflection = obsidian ? 0.22 * tone ** 2 : 0.24 * smoothCoverage(tone, 0.48, 0.88);
        const highlightTone = Math.max((tone - highlightStart) / (1 - highlightStart), 0);
        const highlight = (reflection + 0.4 * highlightTone ** 1.5 + 0.18 * Math.max(bevel, 0))
            * (0.4 + 0.6 * opacity);
        for (let channel = 0; channel < 3; channel++) {
            const base = color[channel] * shade;
            pixels[index + channel] = base + (highlightColor[channel] - base) * highlight;
        }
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
        if (finish === 'metal' || finish === 'obsidian') {
            shadeTrim(pixels, rgb, finish === 'obsidian');
        } else {
            for (let index = 0; index < pixels.data.length; index += 4) {
                if (!pixels.data[index + 3]) continue;
                if (finish === 'emblem') pixels.data[index + 3] *= 1.6;
                const red = pixels.data[index];
                const neutral = Math.max(pixels.data[index + 1], pixels.data[index + 2]);
                const brightness = Math.max(red, neutral);
                const shade = brightness / 148;
                // Shape textures include grey edging alongside the red dyeable cloth.
                // Blend the dye across mixed pixels at the boundary between the two.
                const dyeCoverage = finish === 'shape'
                    ? smoothCoverage((red - neutral) / Math.max(brightness, 1), 0.12, 0.58)
                    : 1;
                for (let channel = 0; channel < 3; channel++) {
                    const dyed = shade <= 1
                        ? rgb[channel] * shade
                        : rgb[channel] + (255 - rgb[channel]) * (shade - 1);
                    const source = pixels.data[index + channel];
                    pixels.data[index + channel] = source + (dyed - source) * dyeCoverage;
                }
            }
        }
        ctx.putImageData(pixels, 0, 0);
    }

    tintedImages.set(image, { color, finish, canvas });
    return canvas;
}

const scaledTrims = new WeakMap();

function scaleTrim(image, trim, width, height) {
    const tinted = tintImage(image, trim.color, trim.id === 'obsidian' ? 'obsidian' : 'metal');
    const cached = scaledTrims.get(tinted);
    if (cached?.width === width && cached.height === height) return cached;

    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(tinted, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height);
    // Tighten the edge transition after scaling while keeping the silhouette antialiased.
    for (let index = 3; index < pixels.data.length; index += 4) {
        const alpha = pixels.data[index] / 255;
        if (alpha > 0 && alpha < 1) {
            pixels.data[index] = 255 * smoothCoverage(alpha, 0.12, 0.88);
        }
    }
    ctx.putImageData(pixels, 0, 0);
    scaledTrims.set(tinted, canvas);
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
    const trim = trims.find(({ id }) => id === design.trim);

    const width = Math.round(canvas.height * 4 / 9);
    const height = width * 2;
    const x = (canvas.width - width) / 2;
    const y = (canvas.height - height) / 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tintImage(images.shape, getDyeColor(design.backgroundColor), 'shape'), x, y, width, height);

    drawLayer(layers, images.detail, masks.detail?.image, getDyeColor(design.detailColor), 0, 0, 128, 256);
    layers.globalCompositeOperation = 'destination-in';
    layers.drawImage(images.shape, 0, 0);
    ctx.drawImage(overlays, x, y, width, height);

    if (images.trim) ctx.drawImage(scaleTrim(images.trim, trim, width, height), x, y);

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

