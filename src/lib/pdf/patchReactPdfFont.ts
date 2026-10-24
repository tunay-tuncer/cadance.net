import { Font } from "@react-pdf/renderer";

/**
 * Patch for upstream @react-pdf/renderer & fontkit issue (#3404).
 *
 * Root cause:
 * When composite glyphs (e.g. Turkish "Ş", composed of "S" + cedilla) are subsetted during
 * PDF generation via fontkit's TTFSubset, fontkit calls `this.font.getGlyph(componentGid)`
 * without passing character codepoints. This caches the base glyph (e.g. capital "S", gid 54)
 * with `codePoints: []`.
 *
 * On subsequent render passes or text layouts (e.g. live preview updates), when `font.layout("Seramik")`
 * is called, fontkit retrieves the cached glyph for "S" which still has `codePoints: []`.
 * Then `@react-pdf/textkit`'s index resolver encounters `codePoints.length === 0` at index 0,
 * resulting in `result[-1] = undefined` and dropping the first character ("S").
 * Hence "Seramik" became "eramik" and "Süpürgelik" became "üpürgelik".
 *
 * This patch intercepts glyph retrieval and text layout on fontkit font instances so that
 * glyph codePoints are always properly populated and never dropped.
 */

let isPatched = false;

function patchFontInstance(font: any) {
    if (!font) return;
    const proto = Object.getPrototypeOf(font);
    if (!proto || proto.__glyphPatched) return;
    proto.__glyphPatched = true;

    // 1. Patch getGlyph to ensure codePoints are populated if characters are supplied
    const originalGetGlyph = proto.getGlyph;
    if (typeof originalGetGlyph === "function") {
        proto.getGlyph = function (glyph: any, characters: number[] = []) {
            const result = originalGetGlyph.call(this, glyph, characters);
            if (
                result &&
                Array.isArray(characters) &&
                characters.length > 0 &&
                (!result.codePoints || result.codePoints.length === 0)
            ) {
                result.codePoints = characters;
            }
            return result;
        };
    }

    // 2. Patch layout to ensure no glyph in glyphRun has empty codePoints when laying out a string
    const originalLayout = proto.layout;
    if (typeof originalLayout === "function") {
        proto.layout = function (string: string, ...args: any[]) {
            const glyphRun = originalLayout.call(this, string, ...args);
            if (glyphRun && Array.isArray(glyphRun.glyphs) && typeof string === "string" && string.length > 0) {
                for (let i = 0; i < glyphRun.glyphs.length; i++) {
                    const glyph = glyphRun.glyphs[i];
                    if (glyph && (!glyph.codePoints || glyph.codePoints.length === 0)) {
                        if (glyphRun.glyphs.length === string.length) {
                            const cp = string.codePointAt(i);
                            if (cp != null) {
                                glyph.codePoints = [cp];
                            }
                        } else if (i === 0) {
                            const cp = string.codePointAt(0);
                            if (cp != null) {
                                glyph.codePoints = [cp];
                            }
                        }
                    }
                }
            }
            return glyphRun;
        };
    }
}

export function patchReactPdfFont() {
    if (isPatched) return;
    isPatched = true;

    const fontStore = Font as any;
    if (!fontStore) return;

    const originalGetFont = fontStore.getFont;
    if (typeof originalGetFont === "function") {
        fontStore.getFont = function (descriptor: any) {
            const fontSource = originalGetFont.call(this, descriptor);
            if (fontSource && !fontSource.__patchHooked) {
                fontSource.__patchHooked = true;
                const origLoad = fontSource.load;
                fontSource.load = async function () {
                    const res = await origLoad.call(this);
                    if (this.data) {
                        patchFontInstance(this.data);
                    }
                    return res;
                };
                if (fontSource.data) {
                    patchFontInstance(fontSource.data);
                }
            }
            return fontSource;
        };
    }

    const originalLoad = fontStore.load;
    if (typeof originalLoad === "function") {
        fontStore.load = async function (descriptor: any) {
            const res = await originalLoad.call(this, descriptor);
            const fontSource = this.getFont(descriptor);
            if (fontSource?.data) {
                patchFontInstance(fontSource.data);
            }
            return res;
        };
    }

    // Patch any already-loaded fonts in fontFamilies
    if (fontStore.fontFamilies) {
        for (const familyKey of Object.keys(fontStore.fontFamilies)) {
            const family = fontStore.fontFamilies[familyKey];
            if (family && Array.isArray(family.sources)) {
                for (const source of family.sources) {
                    if (source?.data) {
                        patchFontInstance(source.data);
                    }
                }
            }
        }
    }
}

// Automatically install the patch when this module is imported
patchReactPdfFont();
