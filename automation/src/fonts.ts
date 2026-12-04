import { continueRender, delayRender, staticFile } from "remotion";

let fontsLoaded = false;

export const loadBrandFonts = (): void => {
  if (fontsLoaded || typeof window === "undefined") {
    return;
  }
  fontsLoaded = true;
  const handle = delayRender("Loading QAB brand fonts");

  const specs: Array<{ family: string; file: string; weight: string }> = [
    { family: "Anton", file: "fonts/Anton-Regular.ttf", weight: "400" },
    { family: "Archivo Black", file: "fonts/ArchivoBlack-Regular.ttf", weight: "400" },
    { family: "Montserrat", file: "fonts/Montserrat-Black.ttf", weight: "900" },
    { family: "Montserrat", file: "fonts/Montserrat-Bold.ttf", weight: "700" },
    { family: "JetBrains Mono", file: "fonts/JetBrainsMono-Bold.ttf", weight: "700" },
  ];

  Promise.all(
    specs.map(async (spec) => {
      const face = new FontFace(spec.family, `url(${staticFile(spec.file)})`, {
        weight: spec.weight,
        style: "normal",
      });
      const loaded = await face.load();
      document.fonts.add(loaded);
    })
  )
    .then(() => continueRender(handle))
    .catch((err) => {
      console.error("Failed to load brand fonts:", err);
      continueRender(handle);
    });
};
