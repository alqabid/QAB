export type WordEmphasis = "normal" | "volt" | "crimson";

export interface WordToken {
  text: string;
  startMs: number;
  endMs: number;
  emphasis: WordEmphasis;
}

export interface CaptionPage {
  startMs: number;
  endMs: number;
  words: WordToken[];
}

export interface ZoomPulse {
  startFrame: number;
  durationFrames: number;
  scale: number;
  shakePx: number;
}

export type StreamPlatform = "TWITCH" | "KICK" | "YOUTUBE" | "NEWS";
export type ShortTemplate = "split" | "irl";
export type ShortFormat = "clip" | "comparison" | "news" | "ranking" | "cartoon";
export type SegmentLayout = "full" | "split" | "dual-split" | "cinema";
export type SegmentKind = "vo-intro" | "clip" | "vo-bridge" | "vo-outro" | "news-broll";

export type CartoonArtStyle =
  | "saturday-2d"
  | "south-park"
  | "anime-2d"
  | "neural-anime"
  | "comic-book"
  | "chibi-pop"
  | "pixar-3d"
  | "spiderverse-3d"
  | "clay-3d"
  | "anime-3d"
  | "vinyl-toy-3d";

export type PhonemeMouthCode = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "X";

export type PhonemeCue = {
  startFrame: number;
  endFrame: number;
  mouth: PhonemeMouthCode;
};

export type SfxCue = {
  frame: number;
  sfx: "whoosh" | "boom" | "pop" | "scratch";
  volume?: number;
};

export type StickerCue = {
  frame: number;
  durationFrames: number;
  emoji: string;
  label?: string;
};

export type FaceTrackKeyframe = {
  frame: number;
  xPct: number;
  yPct: number;
};

export type CartoonBgPreset =
  | "match-video"
  | "living-room"
  | "gaming-studio"
  | "podcast-desk"
  | "city-street"
  | "court-arena"
  | "boxing-ring"
  | "space-station"
  | "custom";

export type CartoonSceneRoom =
  | "living-room"
  | "gaming-studio"
  | "podcast-desk"
  | "city-street"
  | "court-arena"
  | "boxing-ring"
  | "space-station";

export type CartoonCastMode =
  | "likeness"
  | "street-animals"
  | "cyber-heroes"
  | "chibi-toys"
  | "custom";

export type CartoonPoseKey = "talking" | "laughing" | "shocked";

export type CartoonEmotion =
  | "talking"
  | "laughing"
  | "shocked"
  | "angry"
  | "smug"
  | "deadpan"
  | "screaming";

export type CartoonGesture =
  | "idle"
  | "crossed-arms"
  | "peace"
  | "shrug"
  | "point"
  | "hands-up"
  | "facepalm"
  | "laugh-clutch"
  | "wave"
  | "mic"
  | "phone";

export type CartoonCharacterTraits = {
  species: "human" | "fox" | "bulldog" | "cat" | "bear" | "panda" | "alien" | "robot";
  skinTone: string;
  hairStyle:
    | "dreads"
    | "afro"
    | "curly-top"
    | "buzz"
    | "braids"
    | "spiky"
    | "wavy"
    | "cap-backwards"
    | "cap-forwards"
    | "beanie"
    | "hoodie-up";
  hairColor: string;
  hatColor?: string;
  facialHair: "none" | "goatee" | "beard" | "mustache" | "stubble";
  glasses: "none" | "glasses" | "shades";
  headphones: boolean;
  chain: boolean;
  outfitStyle: "tshirt" | "jersey" | "hoodie" | "jacket" | "tracksuit";
  shirtColor: string;
  shirtAccent: string;
  build?: "lean" | "athletic" | "broad";
  jerseyText?: string;
  jerseyNumber?: string;
  armSleeve?: boolean;
  headband?: boolean;
  pantsColor?: string;
  prop?: "none" | "mic" | "phone" | "controller" | "cash" | "remote";
};

export type CartoonCameraShot =
  | "wide-two-shot"
  | "closeup-a"
  | "closeup-b"
  | "over-shoulder-a"
  | "over-shoulder-b"
  | "foreground-reaction"
  | "extreme-closeup"
  | "dutch-punchline"
  | "reaction-split";

export type CartoonCharacterAsset = {
  id: "A" | "B";
  name: string;
  role?: string;
  accentColor: string;
  traits?: CartoonCharacterTraits;
  poses?: {
    talking: string;
    laughing: string;
    shocked: string;
  };
};

export type CartoonBeat = {
  startFrame: number;
  endFrame: number;
  activeSpeaker: "A" | "B" | "BOTH";
  poseA: CartoonPoseKey;
  poseB?: CartoonPoseKey;
  emotionA?: CartoonEmotion;
  emotionB?: CartoonEmotion;
  gestureA?: CartoonGesture;
  gestureB?: CartoonGesture;
  cameraShot: CartoonCameraShot;
  reactionTag?: string;
};

export type CartoonSceneData = {
  style: CartoonArtStyle;
  bgPreset: CartoonBgPreset;
  castMode: CartoonCastMode;
  renderMode?: "vector-rig" | "ai-sprites";
  sceneRoom?: CartoonSceneRoom;
  roomPalette?: {
    wall: string;
    accent: string;
    floor: string;
  };
  bgImageSrc?: string;
  audioSrc: string;
  audioStartFromFrame: number;
  characters: CartoonCharacterAsset[];
  beats: CartoonBeat[];
  audioEnvelope: number[];
  mouthCues?: PhonemeCue[];
  sfxCues?: SfxCue[];
  stickerCues?: StickerCue[];
  seamlessLoop?: boolean;
  styleBadge?: string;
};

export type CartoonThumbProps = {
  cartoonScene: CartoonSceneData;
  headline: string;
  kicker: string;
  brandName: string;
  brandHandle: string;
};

export type TimelineSegment = {
  id: string;
  kind: SegmentKind;
  startFrame: number;
  durationFrames: number;
  layout: SegmentLayout;
  videoSrc: string;
  videoStartFromFrame?: number;
  videoVolume: number;
  secondaryVideoSrc?: string;
  secondaryStartFromFrame?: number;
  voSrc?: string;
  captions: CaptionPage[];
  zoomPulses: ZoomPulse[];
  transitionIn?: "none" | "whip";
  facecamBox?: [number, number, number, number];
  gameFocusBox?: [number, number, number, number];
  faceFocus?: [number, number];
  faceTrack?: FaceTrackKeyframe[];
  sourceWidth?: number;
  sourceHeight?: number;
  rankNumber?: number;
  rankLabel?: string;
};

export type SourceVideoCallout = {
  videoTitle: string;
  channelName: string;
  watchUrl?: string;
  partNumber?: number;
  totalParts?: number;
  isMovie?: boolean;
  ctaText?: string;
};

export type ShortEditStyle =
  | "original"
  | "motion-graphics"
  | "animated-story"
  | "kinetic-minimal"
  | "vintage-dossier"
  | "editorial-explainer";

export type ShortJobProps = {
  projectId: string;
  format?: ShortFormat;
  editStyle?: ShortEditStyle;
  videoSrc: string;
  durationInFrames: number;
  fps: number;
  template: ShortTemplate;
  brandName: string;
  brandHandle: string;
  streamerHandle: string;
  platform: StreamPlatform;
  hookSublabel: string;
  hookHeadline: string;
  captions: CaptionPage[];
  zoomPulses: ZoomPulse[];
  introVoSrc?: string;
  introVoDurationFrames?: number;
  segments?: TimelineSegment[];
  whooshFrames?: number[];
  sfxCues?: SfxCue[];
  stickerCues?: StickerCue[];
  seamlessLoop?: boolean;
  musicSrc?: string;
  musicBaseVolume?: number;
  continuousVoSrc?: string;
  globalCaptions?: CaptionPage[];
  rankingTitle?: string;
  rankingItems?: Array<{ rank: number; label: string }>;
  cartoonScene?: CartoonSceneData;
  sourceCallout?: SourceVideoCallout;
};

export type ThumbHeadlineWord = {
  text: string;
  style: "boldWhite" | "lightYellow";
};

export type ThumbStyleVariant = "editorial-gold" | "editorial-stack" | "neon-cyber";

export type PosterTheme =
  | "dark-doc-top"
  | "dark-doc-bottom"
  | "video-frame-3d-blue"
  | "mafiathon-vintage"
  | "sunset-3d-gold"
  | "cyber-tall-blue"
  | "chrome-gold-collab"
  | "blockbuster-impact"
  | "studio-magazine-hdr"
  | "vs-1v1-boxing";

export type ThumbDesign = {
  posterTheme: PosterTheme;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  topLine: string;
  mainTitle: string;
  bottomLine: string;
  fighterA?: string;
  fighterB?: string;
  categoryBadge?: string;
  sceneConcept?: string;
};

export type ThumbJobProps = {
  bgImageSrc: string;
  subjectImageSrc?: string;
  secondarySubjectImageSrc?: string;
  brandName: string;
  brandHandle?: string;
  avatarSrc?: string;
  styleVariant?: ThumbStyleVariant;
  design?: ThumbDesign;
  kicker: string;
  headlineWords: ThumbHeadlineWord[];
  pillText: string;
};

export type StoryboardTransition = "slide" | "wipe" | "fade" | "flip" | "clock-wipe" | "none";

export type StoryboardMotion =
  | "zoom-in"
  | "zoom-out"
  | "pan-left"
  | "pan-right"
  | "dramatic-push"
  | "bounce-talk";

export type StoryboardCharacter = {
  id: string;
  name: string;
  visualPrompt: string;
  voice?: string;
  imageUrl?: string;
  accentColor?: string;
  traits?: CartoonCharacterTraits;
};

export type StoryboardScene = {
  id: string;
  speakerName: string;
  dialogue: string;
  visualPrompt: string;
  emotion?: CartoonEmotion;
  gesture?: CartoonGesture;
  motion?: StoryboardMotion;
  transition?: StoryboardTransition;
  transitionFrames?: number;
  sfx?: "whoosh" | "boom" | "pop" | "scratch" | "none";
  durationInFrames: number;
  bgImageSrc?: string;
  characterSpriteSrc?: string;
  animatedVideoSrc?: string;
  audioSrc?: string;
  captions?: CaptionPage[];
};

export type StoryboardJobProps = {
  projectId: string;
  title: string;
  style: CartoonArtStyle;
  brandName: string;
  brandHandle: string;
  fps: number;
  durationInFrames: number;
  characters: StoryboardCharacter[];
  scenes: StoryboardScene[];
  musicSrc?: string;
  musicBaseVolume?: number;
  seamlessLoop?: boolean;
};

export type WorldNewsCategory =
  | "world"
  | "sports"
  | "entertainment"
  | "politics"
  | "tech"
  | "genz"
  | "campus";

export type NewsRegion = "global" | "us" | "uk" | "europe" | "africa" | "middle-east";

export type NewsStyle =
  | "tabloid-brief"
  | "genz-culture"
  | "split-broadcast"
  | "direct-clip"
  | "deep-brief"
  | "motion-graphics"
  | "animated-story";

export type NewsSubject = {
  name: string;
  role?: string;
  imageSrc?: string;
  accentColor?: string;
};

export type NewsBeat = {
  id: string;
  text: string;
  layout?: "full" | "split";
  visualPrompt?: string;
  videoQuery?: string;
  keepOriginalAudio?: boolean;
  bgImageSrc?: string;
  bgVideoSrc?: string;
  bgVideoStartFrame?: number;
  secondaryVideoSrc?: string;
  secondaryVideoStartFrame?: number;
  videoCredit?: string;
  speakerName?: string;
  speakerRole?: string;
  subjects?: NewsSubject[];
  highlightStat?: string;
  lowerThird?: string;
  motion?: StoryboardMotion;
  transition?: StoryboardTransition;
  transitionFrames?: number;
  sfx?: "whoosh" | "boom" | "pop" | "scratch" | "none";
  durationInFrames: number;
  audioSrc?: string;
  captions?: CaptionPage[];
};

export type WorldNewsJobProps = {
  projectId: string;
  category: WorldNewsCategory;
  region?: NewsRegion;
  newsStyle?: NewsStyle;
  headline: string;
  kicker?: string;
  sourceName: string;
  tickerText?: string;
  brandName: string;
  brandHandle: string;
  fps: number;
  durationInFrames: number;
  beats: NewsBeat[];
  musicSrc?: string;
  musicBaseVolume?: number;
  heroImageSrc?: string;
};

export type DocumentaryTone = "investigative" | "prestige" | "rise-and-fall" | "tech-empire";
export type DocumentaryVisualStyle =
  | "motion-graphics"
  | "vintage-dossier"
  | "cinematic-hybrid"
  | "animated-explainer"
  | "kinetic-editorial"
  | "tech-blueprint"
  | "noir-chronicle"
  | "stylized-cartoon";
export type ShotcraftRecipe =
  | "none"
  | "kinetic-stat-burst"
  | "timeline-chronicle"
  | "split-evidence-desk"
  | "spotlight-quote-card";
export type DocumentaryThumbMood = "auto" | "mugshot-drama" | "spotlight-stage" | "empire-noir" | "scandal-files";

export type DocumentaryThumbHeadlineLine = {
  text: string;
  highlight?: boolean;
};

export type DocumentaryThumbDesignSpec = {
  placement: "top-left" | "bottom-left" | "center-bottom" | "top-center" | "right-stack" | "split-top-bottom";
  typography: "editorial-serif" | "bold-condensed" | "clean-geometric" | "brutalist-impact";
  headlineLines: DocumentaryThumbHeadlineLine[];
  subHook?: string;
  primaryTextColor: string;
  highlightTextColor: string;
  accentColor: string;
  scrimStyle: "left-fade" | "right-fade" | "bottom-fade" | "top-fade" | "radial-vignette";
  includeSubjectCutout?: boolean;
  cutoutSide?: "left" | "right" | "center";
  conceptSummary?: string;
};
export type DocumentaryBeatLayout =
  | "narrative-flow"
  | "cinema-broll"
  | "impact-word"
  | "black-breath"
  | "framed-portrait"
  | "cinematic-video"
  | "paper-dossier"
  | "dossier-split"
  | "social-spotlight"
  | "timeline-arc"
  | "stat-impact"
  | "quote-spotlight"
  | "music-moment"
  | "motion-chart"
  | "motion-collage"
  | "motion-map-network"
  | "motion-split-compare"
  | "motion-kinetic-headlines"
  | "motion-process-flow";

export type DocumentaryMotionData = {
  chartPoints?: Array<{ label: string; value: number; display?: string }>;
  chartUnit?: string;
  mapNodes?: Array<{ name: string; x: number; y: number; lon?: number; lat?: number; active?: boolean }>;
  compareLeft?: { label: string; value: string; percent: number };
  compareRight?: { label: string; value: string; percent: number };
  flowSteps?: Array<{ step: string; title: string; detail?: string }>;
  collagePhotos?: string[];
  highlightPhrase?: string;
  pressSource?: string;
};

export type DocumentaryVisualCue = {
  kind: "video" | "photo" | "clipping";
  src?: string;
  videoStartFrame?: number;
  videoDurationFrames?: number;
  aspectRatio?: number;
  credit?: string;
  headline?: string;
  highlightText?: string;
  sourceLabel?: string;
  durationFraction?: number;
};

export type DocumentaryMusicSnippet = {
  audioSrc: string;
  coverSrc?: string;
  trackName: string;
  artistName: string;
  releaseYear?: string;
};

export type VerifiedSocial = {
  platform: "x" | "instagram" | "youtube" | "tiktok" | "facebook" | "spotify" | "website";
  label: string;
  handle: string;
  url: string;
  verifiedSource: string;
  followers?: string;
  bio?: string;
  avatarUrl?: string;
};

export type BibliographySource = {
  id: number;
  title: string;
  publisher: string;
  url: string;
  date?: string;
  type: "encyclopedia" | "wikidata" | "official" | "news" | "media";
};

export type DocumentaryTimelineNode = {
  year: string;
  label: string;
  active?: boolean;
};

export type DocumentaryBeat = {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  chapterEra?: string;
  isChapterOpener?: boolean;
  layout: DocumentaryBeatLayout;
  narration: string;
  durationInFrames: number;
  audioSrc?: string;
  captions?: CaptionPage[];
  bgVideoSrc?: string;
  bgVideoStartFrame?: number;
  bgVideoDurationFrames?: number;
  bgImageSrc?: string;
  bgImageAspect?: number;
  emphasisWords?: string[];
  sourceCredit?: string;
  mediaCredit?: string;
  onScreenTitle?: string;
  bullets?: string[];
  quoteText?: string;
  quoteAuthor?: string;
  statValue?: string;
  statLabel?: string;
  shotRecipe?: ShotcraftRecipe;
  motionData?: DocumentaryMotionData;
  social?: VerifiedSocial;
  timelineNodes?: DocumentaryTimelineNode[];
  citationLabel?: string;
  visualCues?: DocumentaryVisualCue[];
  highlightText?: string;
  pressHeadline?: string;
  musicSnippet?: DocumentaryMusicSnippet;
  transitionIn?: "whip-pan" | "crash-zoom-burn" | "rack-focus" | "shutter-snap" | "fade";
  sfx?: "whoosh" | "boom" | "pop" | "paper" | "shutter" | "none";
};

export type DocumentaryJobProps = {
  projectId: string;
  topic: string;
  subjectType: "person" | "topic";
  title: string;
  subtitle: string;
  tone: DocumentaryTone;
  visualStyle?: DocumentaryVisualStyle;
  accentColor: string;
  brandName: string;
  brandHandle: string;
  fps: number;
  durationInFrames: number;
  showCaptions?: boolean;
  beats: DocumentaryBeat[];
  verifiedSocials: VerifiedSocial[];
  bibliography: BibliographySource[];
  musicSrc?: string;
  musicBaseVolume?: number;
  heroImageSrc?: string;
};

export type DocumentaryThumbProps = {
  displayWord: string;
  topicLabel?: string;
  documentaryTitle?: string;
  plaqueTitle: string;
  plaqueSub?: string;
  kicker?: string;
  mood: DocumentaryThumbMood;
  visualStyle?: DocumentaryVisualStyle;
  accentColor: string;
  bgImageSrc?: string;
  subjectCutoutSrc?: string;
  subjectPhotoFallbackSrc?: string;
  showPlaque?: boolean;
  mode?: "generated" | "custom" | "video-frame";
  customThumbSrc?: string;
  selfDesignedSrc?: string;
  designSpec?: DocumentaryThumbDesignSpec;
};

export type WisdomVisualBeatKind =
  | "speaker-spotlight"
  | "number-impact"
  | "contrast-shift"
  | "quote-thread"
  | "step-loop"
  | "kinetic-statement";

export type WisdomVisualBeat = {
  id: string;
  startFrame: number;
  endFrame: number;
  sceneKind: WisdomVisualBeatKind;
  eyebrow: string;
  headline: string;
  spokenExcerpt: string;
  highlightWord: string;
  metricValue?: string;
  metricLabel?: string;
  contrastLeft?: string;
  contrastRight?: string;
  threadLines?: Array<{ from: "them" | "me"; text: string; reaction?: string }>;
  loopSteps?: Array<{ step: string; title: string; detail: string }>;
  mentionedYear?: string;
  mentionedLocation?: { label: string; lon: number; lat: number };
  accentColor?: string;
};

export type WisdomSegment = {
  id: string;
  countdownNumber?: number;
  title: string;
  speaker: string;
  sourceCredit?: string;
  videoSrc: string;
  faceImageSrc?: string;
  speakerCutoutSrc?: string;
  videoDurationFrames: number;
  startFromFrame?: number;
  durationInFrames: number;
  captions: CaptionPage[];
  visualBeats?: WisdomVisualBeat[];
};

export type WisdomJobProps = {
  projectId: string;
  title: string;
  aspect: "9:16" | "16:9";
  isCountdown: boolean;
  editStyle?: ShortEditStyle;
  brandName: string;
  brandHandle: string;
  fps: number;
  durationInFrames: number;
  segments: WisdomSegment[];
  musicSrc?: string;
  musicBaseVolume?: number;
};

export type WisdomThumbProps = {
  faceImageSrc?: string;
  speakerCutoutSrc?: string;
  fullTitle?: string;
  quoteText: string;
  speakerName: string;
  topicTag?: string;
  brandHandle?: string;
};


