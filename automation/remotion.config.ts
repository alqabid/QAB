import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
// Use 'swangle' on GPU-less Linux CI runners (GitHub Actions) and 'angle' locally so WebGL 3D renders crisply
Config.setChromiumOpenGlRenderer(
  process.env.CI || process.platform === "linux" ? "swangle" : "angle"
);
