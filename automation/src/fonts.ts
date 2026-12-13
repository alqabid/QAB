import { continueRender, delayRender, staticFile } from "remotion";

let fontsLoaded = false;

export const loadBrandFonts = (): void => {
  if (fontsLoaded || typeof window === "undefined") {
    return;
  }
  fontsLoaded = true;
  const handle = delayRender("Loading QAB brand fonts");

  const specs: Array<{
    family: string;
    file: string;
    weight: string;
    style: "normal" | "italic";
  }> = [
    { family: "Inter", file: "fonts/Inter-Regular.ttf", weight: "400", style: "normal" },
    { family: "Inter", file: "fonts/Inter-Medium.ttf", weight: "500", style: "normal" },
    { family: "Inter", file: "fonts/Inter-SemiBold.ttf", weight: "600", style: "normal" },
    { family: "Inter", file: "fonts/Inter-Bold.ttf", weight: "700", style: "normal" },
    { family: "Inter", file: "fonts/Inter-ExtraBold.ttf", weight: "800", style: "normal" },
    { family: "DM Serif Display", file: "fonts/DMSerifDisplay-Regular.ttf", weight: "400", style: "normal" },
    { family: "Anton", file: "fonts/Anton-Regular.ttf", weight: "400", style: "normal" },
    { family: "Archivo Black", file: "fonts/ArchivoBlack-Regular.ttf", weight: "400", style: "normal" },
    { family: "Montserrat", file: "fonts/Montserrat-Black.ttf", weight: "900", style: "normal" },
    { family: "Montserrat", file: "fonts/Montserrat-BlackItalic.ttf", weight: "900", style: "italic" },
    { family: "Montserrat", file: "fonts/Montserrat-Bold.ttf", weight: "700", style: "normal" },
    { family: "Montserrat", file: "fonts/Montserrat-BoldItalic.ttf", weight: "700", style: "italic" },
    { family: "Montserrat", file: "fonts/Montserrat-LightItalic.ttf", weight: "300", style: "italic" },
    { family: "Yellowtail", file: "fonts/Yellowtail-Regular.ttf", weight: "400", style: "normal" },
    { family: "Titan One", file: "fonts/TitanOne-Regular.ttf", weight: "400", style: "normal" },
    { family: "JetBrains Mono", file: "fonts/JetBrainsMono-Bold.ttf", weight: "700", style: "normal" },
  ];

  Promise.all(
    specs.map(async (spec) => {
      try {
        const face = new FontFace(spec.family, `url(${staticFile(spec.file)})`, {
          weight: spec.weight,
          style: spec.style,
        });
        const loaded = await face.load();
        document.fonts.add(loaded);
      } catch (err) {
        console.warn(`Optional font ${spec.family} skipped:`, err);
      }
    })
  )
    .then(() => continueRender(handle))
    .catch((err) => {
      console.error("Failed to load brand fonts:", err);
      continueRender(handle);
    });
};
