import React, { useEffect, useRef, useState } from 'react';
import Layout from '@theme/Layout';
import { translate } from '@docusaurus/Translate';
import useBaseUrl from '@docusaurus/useBaseUrl';
import { defaultDesign, details, drawCape, dyeLightness, emblems, getCapeFiles, getDyeColor, loadCapeImage, shapes, swatches, trims } from '../utils/guildCape';
import styles from './guild-emblem-designer.module.css';

const fields = [
    { key: 'shape', label: 'Cape shape', options: shapes },
    { key: 'detail', label: 'Detail pattern', options: details },
    { key: 'emblem', label: 'Emblem', options: emblems },
    { key: 'trim', label: 'Trim', options: trims },
];

const colorLayers = [
    { key: 'backgroundColor', label: 'Background' },
    { key: 'detailColor', label: 'Detail' },
    { key: 'emblemColor', label: 'Emblem' },
];

const wiki = 'https://wiki.guildwars.com/wiki/Creating_a_cape';
const randomItem = (items) => items[Math.floor(Math.random() * items.length)];
const t = (id, message) => translate({ id: `capeDesigner.${id}`, message });

function optionLabel(field, option) {
    if (field === 'trim' || option.id === 'none') return t(`option.${option.id}`, option.label);
    if (field === 'emblem' && !/^\d+$/.test(option.label)) return option.label;

    const messages = { shape: 'Shape {number}', detail: 'Pattern {number}', emblem: 'Emblem {number}' };
    return translate({ id: `capeDesigner.numbered.${field}`, message: messages[field] }, { number: option.label });
}

export default function GuildEmblemDesigner() {
    const [design, setDesign] = useState(defaultDesign);
    const [activeColor, setActiveColor] = useState('backgroundColor');
    const [masks, setMasks] = useState({});
    const [importError, setImportError] = useState('');
    const [assets, setAssets] = useState(null);
    const canvas = useRef(null);
    const pending = useRef({});
    const baseUrl = useBaseUrl('/img/guild-cape/');
    const { shape, detail, emblem, trim } = getCapeFiles(design, masks);
    const assetKey = JSON.stringify([shape, detail, emblem, trim]);
    const currentAssets = assets?.key === assetKey ? assets : null;
    const color = design[activeColor];
    const colorLayer = colorLayers.find(({ key }) => key === activeColor);
    const colorLabel = t(`layer.${activeColor}`, colorLayer.label);
    const trimColor = trims.find(({ id }) => id === design.trim).color;

    useEffect(() => {
        let cancelled = false;
        const files = Object.entries({ shape, detail, emblem, trim });
        Promise.all(files.map(async ([layer, file]) => {
            const url = file ? baseUrl + file.replace(/[^/]+$/, encodeURIComponent) : null;
            return [layer, await loadCapeImage(url)];
        })).then((images) => {
            if (!cancelled) setAssets({ key: assetKey, images: Object.fromEntries(images) });
        }).catch(() => {
            if (!cancelled) setAssets({ key: assetKey, failed: true });
        });
        return () => { cancelled = true; };
    }, [assetKey, baseUrl, shape, detail, emblem, trim]);

    useEffect(() => {
        if (currentAssets?.images) drawCape(canvas.current, design, currentAssets.images, masks);
    }, [currentAssets, design, masks]);

    function update(key, value) {
        setDesign((previous) => ({ ...previous, [key]: value }));
    }

    function updateDye(patch) {
        setDesign((previous) => ({
            ...previous,
            [activeColor]: { ...previous[activeColor], ...patch },
        }));
    }

    function clearMask(layer) {
        delete pending.current[layer];
        setMasks((previous) => ({ ...previous, [layer]: undefined }));
        setImportError('');
    }

    async function importMask(layer, event) {
        const file = event.target.files[0];
        event.target.value = '';
        if (!file) return;

        pending.current[layer] = file;
        setImportError('');
        const url = URL.createObjectURL(file);
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            if (pending.current[layer] === file) {
                setMasks((previous) => ({ ...previous, [layer]: { image, name: file.name } }));
            }
        } catch {
            if (pending.current[layer] === file) {
                setImportError(t('importError', 'This image could not be opened. Choose a valid PNG.'));
            }
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    function replaceDesign(nextDesign) {
        pending.current = {};
        setMasks({});
        setImportError('');
        setDesign(nextDesign);
    }

    function randomize() {
        const options = Object.fromEntries(fields.map(({ key, options }) => [key, randomItem(options).id]));
        const colors = Object.fromEntries(colorLayers.map(({ key }) => [key, {
            swatch: randomItem(swatches),
            lightness: dyeLightness.min + Math.floor(Math.random() * (dyeLightness.max - dyeLightness.min + 1)),
        }]));
        replaceDesign({ ...options, ...colors });
    }

    const title = t('title', 'Guild Emblem Designer');
    const description = t('description', 'Design a guild cape, choose its colors, and export a transparent PNG.');

    return (
        <Layout title={title} description={description}>
            <main className={styles.page}>
                <header className={styles.heading}>
                    <h1>{title}</h1>
                    <p>{description}</p>
                </header>
                <div className={styles.workbench}>
                    <section className={styles.preview} aria-label={t('preview', 'Cape preview')}>
                        <div className={styles.stage}>
                            <canvas ref={canvas} width="960" height="1440" role="img" aria-label={t('preview', 'Cape preview')} />
                            {!currentAssets && <p className={styles.previewStatus} role="status">{t('loading', 'Loading cape artwork…')}</p>}
                            {currentAssets?.failed && <p className={styles.previewStatus} role="alert">{t('assetError', 'This cape artwork could not be loaded. Try selecting another layer.')}</p>}
                        </div>
                        <div className={styles.actions}>
                            <button type="button" className={styles.primary} disabled={!currentAssets?.images} onClick={() => {
                                const link = document.createElement('a');
                                link.href = canvas.current.toDataURL('image/png');
                                link.download = 'guild-cape.png';
                                link.click();
                            }}>{t('download', 'Download PNG')}</button>
                            <button type="button" onClick={randomize}>{t('random', 'Randomize')}</button>
                            <button type="button" onClick={() => replaceDesign(defaultDesign)}>{t('reset', 'Reset')}</button>
                        </div>
                    </section>

                    <div className={styles.controls}>
                        <section aria-labelledby="cape-layers">
                            <h2 id="cape-layers">{t('layers', 'Cape layers')}</h2>
                            <div className={styles.selects}>
                                {fields.map(({ key, label, options }) => (
                                    <label key={key}>
                                        <span className={styles.layerLabel}>
                                            {t(`field.${key}`, label)}
                                            {key === 'trim' && trimColor && (
                                                <span className={styles.trimSwatch} style={{ backgroundColor: trimColor }} aria-hidden="true" />
                                            )}
                                        </span>
                                        <select value={masks[key] ? 'imported' : design[key]} onChange={(event) => {
                                            clearMask(key);
                                            update(key, event.target.value);
                                        }}>
                                            {masks[key] && <option value="imported" disabled>{masks[key].name}</option>}
                                            {options.map((option) => (
                                                <option key={option.id} value={option.id}>{optionLabel(key, option)}</option>
                                            ))}
                                        </select>
                                    </label>
                                ))}
                            </div>
                        </section>
                        <section aria-labelledby="cape-colors">
                            <h2 id="cape-colors">{t('colors', 'Colors')}</h2>
                            <div className={styles.colorLayers} role="group" aria-labelledby="cape-colors">
                                {colorLayers.map(({ key, label }) => (
                                    <button key={key} type="button" aria-pressed={key === activeColor} onClick={() => setActiveColor(key)}>
                                        <span style={{ backgroundColor: getDyeColor(design[key]) }} aria-hidden="true" />
                                        {t(`layer.${key}`, label)}
                                    </button>
                                ))}
                            </div>
                            <div className={styles.swatches} role="group" aria-label={t('palette', 'Reference palette')}>
                                {swatches.map((swatch) => (
                                    <button key={swatch} type="button" aria-label={swatch.toUpperCase()} title={swatch.toUpperCase()}
                                        aria-pressed={swatch === color.swatch} style={{ backgroundColor: swatch }}
                                        onClick={() => updateDye({ swatch })} />
                                ))}
                            </div>
                            <div className={styles.lightness}>
                                <label htmlFor="cape-lightness">{t('lightness', 'Brightness')}</label>
                                <input id="cape-lightness" type="range" min={dyeLightness.min} max={dyeLightness.max}
                                    aria-label={t('lightness', 'Brightness') + ' · ' + colorLabel} value={color.lightness}
                                    style={{ '--dye-dark': getDyeColor({ ...color, lightness: dyeLightness.min }),
                                        '--dye-light': getDyeColor({ ...color, lightness: dyeLightness.max }) }}
                                    onChange={(event) => updateDye({ lightness: event.target.valueAsNumber })} />
                                <span aria-hidden="true">{color.lightness}</span>
                            </div>
                        </section>
                        <details className={styles.imports}>
                            <summary>{t('import', 'Import a PNG layer')}</summary>
                            <p>{t('importHelp', 'Use a transparent PNG. The editor recolors its visible pixels with the selected layer color.')}</p>
                            <div className={styles.selects}>
                                {['detail', 'emblem'].map((layer) => (
                                    <div key={layer}>
                                        <label>
                                            <span>{layer === 'detail' ? t('detailPng', 'Detail PNG') : t('emblemPng', 'Emblem PNG')}</span>
                                            <input type="file" accept="image/png" onChange={(event) => importMask(layer, event)} />
                                        </label>
                                        {masks[layer] && (
                                            <button type="button" className={styles.remove} onClick={() => clearMask(layer)}>
                                                {t('remove', 'Remove image')}
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                            {importError && <p role="alert">{importError}</p>}
                        </details>
                        <p className={styles.reference}>
                            {t('reference', 'Cape artwork © ArenaNet. Fan-made tool. The reference palette approximates the in-game swatches.')}
                            {' '}<a href={wiki}>{t('wiki', 'Guild Wars Wiki cape catalog')}</a>
                        </p>
                    </div>
                </div>
            </main>
        </Layout>
    );
}
