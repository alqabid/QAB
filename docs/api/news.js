import crypto from "node:crypto";
import { jsonResponse, verifySessionRequest } from "./_session.js";
import { buildXNewsFeedSpecs } from "./_x-trends.js";

const FEED_SOURCES = {
  world: [
    { name: "Sky News World", url: "https://feeds.skynews.com/feeds/rss/world.xml" },
    { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "BBC News Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC16niRr50-MSBwiO3YDb3RA" },
    { name: "Sky News Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCoMdktPbSTixAyNGwb-UYkQ" },
    {
      name: "Google News World",
      url: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  sports: [
    { name: "Sky News Sports", url: "https://feeds.skynews.com/feeds/rss/sports.xml" },
    { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
    { name: "ESPN Top News", url: "https://www.espn.com/espn/rss/news" },
    { name: "ESPN Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCiWLfSweyRNmLpgEHekhoAg" },
    {
      name: "Google News Sports",
      url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  entertainment: [
    { name: "Sky News Entertainment", url: "https://feeds.skynews.com/feeds/rss/entertainment.xml" },
    {
      name: "BBC Entertainment",
      url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
    },
    { name: "Entertainment Tonight Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCdtXPiqI2cLorKaPrfpKc4g" },
    {
      name: "Google News Entertainment",
      url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  politics: [
    { name: "Sky News Politics", url: "https://feeds.skynews.com/feeds/rss/politics.xml" },
    { name: "BBC Politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
    {
      name: "Google News Politics",
      url: "https://news.google.com/rss/search?q=global+politics+OR+election+OR+summit+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  tech: [
    { name: "Sky News Tech", url: "https://feeds.skynews.com/feeds/rss/technology.xml" },
    { name: "BBC Technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
    {
      name: "Google News Tech",
      url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
    },
  ],
  genz: [
    {
      name: "Google News Rap & Culture",
      url: "https://news.google.com/rss/search?q=(rapper+OR+hip-hop+OR+Drake+OR+Kendrick+OR+Travis+Scott+OR+Playboi+Carti+OR+Billboard+OR+musician+OR+NBA+OR+NFL)+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
    { name: "XXL Mag", url: "https://www.xxlmag.com/feed/" },
    { name: "Complex Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCE_--R1P5-kfBzHTca0dsnw" },
    { name: "Billboard Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCsVcseUYbYjldc-XgcsiEbg" },
    {
      name: "Google News Music & Athletes",
      url: "https://news.google.com/rss/search?q=(Afrobeats+OR+UK+rap+OR+Central+Cee+OR+Burna+Boy+OR+Tyla+OR+NBA+player+OR+athlete)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
  ],
  campus: [
    {
      name: "Google News Campus US",
      url: "https://news.google.com/rss/search?q=(university+OR+college+OR+high+school+OR+students+OR+campus+OR+NCAA)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
    },
    {
      name: "Google News Campus UK & World",
      url: "https://news.google.com/rss/search?q=(students+OR+university+campus+OR+school)+UK+OR+Europe+OR+Africa+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
    },
  ],
};

// Google Trends feeds are uncategorized; only used in "all" scans and strictly auto-classified by content.
const TRENDS_FEEDS = {
  global: [{ name: "Google Trends US", url: "https://trends.google.com/trending/rss?geo=US" }],
  us: [{ name: "Google Trends US", url: "https://trends.google.com/trending/rss?geo=US" }],
  uk: [{ name: "Google Trends UK", url: "https://trends.google.com/trending/rss?geo=GB" }],
  africa: [
    { name: "Google Trends Nigeria", url: "https://trends.google.com/trending/rss?geo=NG" },
    { name: "Google Trends South Africa", url: "https://trends.google.com/trending/rss?geo=ZA" },
  ],
  "middle-east": [{ name: "Google Trends UAE", url: "https://trends.google.com/trending/rss?geo=AE" }],
};

const REGION_CATEGORY_FEEDS = {
  us: {
    world: [
      {
        name: "Google News US",
        url: "https://news.google.com/rss/headlines/section/topic/NATION?hl=en-US&gl=US&ceid=US:en",
      },
      {
        name: "Google News US News",
        url: "https://news.google.com/rss/search?q=(United+States+OR+America+OR+Washington+OR+New+York+OR+California)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    sports: [
      { name: "ESPN Top News", url: "https://www.espn.com/espn/rss/news" },
      {
        name: "Google News US Sports",
        url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-US&gl=US&ceid=US:en",
      },
    ],
    entertainment: [
      {
        name: "Google News US Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-US&gl=US&ceid=US:en",
      },
      {
        name: "Google News US Celebrity",
        url: "https://news.google.com/rss/search?q=(Hollywood+OR+Billboard+OR+Grammy+OR+Netflix+OR+actor+OR+singer+OR+movie)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    politics: [
      {
        name: "Google News US Politics",
        url: "https://news.google.com/rss/search?q=(White+House+OR+Congress+OR+Senate+OR+Supreme+Court+OR+Trump)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    tech: [
      {
        name: "Google News US Tech",
        url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-US&gl=US&ceid=US:en",
      },
    ],
    genz: [
      {
        name: "Google News US Rap & Culture",
        url: "https://news.google.com/rss/search?q=(US+rapper+OR+Drake+OR+Kendrick+OR+Travis+Scott+OR+NBA+OR+NFL+OR+musician)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
      { name: "XXL Mag", url: "https://www.xxlmag.com/feed/" },
    ],
    campus: [
      {
        name: "Google News Campus US",
        url: "https://news.google.com/rss/search?q=(university+OR+college+OR+high+school+OR+students+OR+campus+OR+NCAA)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
  },
  uk: {
    world: [
      { name: "BBC UK", url: "https://feeds.bbci.co.uk/news/uk/rss.xml" },
      { name: "Sky News UK", url: "https://feeds.skynews.com/feeds/rss/uk.xml" },
      {
        name: "Google News UK",
        url: "https://news.google.com/rss/search?q=(UK+OR+Britain+OR+London+OR+Manchester)+news+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    sports: [
      { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
      { name: "Sky News Sports", url: "https://feeds.skynews.com/feeds/rss/sports.xml" },
      {
        name: "Google News UK Sports",
        url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    entertainment: [
      {
        name: "BBC Entertainment",
        url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
      },
      { name: "Sky News Entertainment", url: "https://feeds.skynews.com/feeds/rss/entertainment.xml" },
      {
        name: "Google News UK Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    politics: [
      { name: "BBC Politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
      { name: "Sky News Politics", url: "https://feeds.skynews.com/feeds/rss/politics.xml" },
    ],
    tech: [
      {
        name: "Google News UK Tech",
        url: "https://news.google.com/rss/search?q=(UK+OR+Britain+OR+London)+(tech+OR+AI+OR+startup+OR+Ofcom+OR+cyber)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    genz: [
      {
        name: "Google News UK Culture",
        url: "https://news.google.com/rss/search?q=(Central+Cee+OR+Stormzy+OR+Skepta+OR+Dave+OR+Raye+OR+UK+rap+OR+grime+OR+Glastonbury)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    campus: [
      {
        name: "Google News UK Campus",
        url: "https://news.google.com/rss/search?q=(UK+university+OR+Oxford+OR+Cambridge+OR+GCSE+OR+A-level+OR+students)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
  },
  europe: {
    world: [
      { name: "BBC Europe", url: "https://feeds.bbci.co.uk/news/world/europe/rss.xml" },
      {
        name: "Google News Europe",
        url: "https://news.google.com/rss/search?q=(Europe+OR+EU+OR+France+OR+Germany+OR+Spain+OR+Italy)+news+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    sports: [
      {
        name: "Google News Europe Sports",
        url: "https://news.google.com/rss/search?q=(Champions+League+OR+La+Liga+OR+Bundesliga+OR+Serie+A+OR+Ligue+1+OR+Euro+football)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    entertainment: [
      {
        name: "Google News Europe Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-IE&gl=IE&ceid=IE:en",
      },
      {
        name: "Google News Europe Film & Music",
        url: "https://news.google.com/rss/search?q=(Cannes+OR+Eurovision+OR+Berlinale+OR+Venice+film+OR+Paris+concert+OR+European+singer)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    politics: [
      {
        name: "Google News Europe Politics",
        url: "https://news.google.com/rss/search?q=(European+Union+OR+Brussels+OR+Macron+OR+Germany+OR+Poland+OR+Ukraine+OR+NATO)+politics+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    tech: [
      {
        name: "Google News Europe Tech",
        url: "https://news.google.com/rss/search?q=(EU+OR+Europe+OR+Germany+OR+France)+(AI+Act+OR+startup+OR+tech+OR+GDPR+OR+space)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    genz: [
      {
        name: "Google News Europe Culture",
        url: "https://news.google.com/rss/search?q=(European+rapper+OR+Eurovision+OR+Rosalia+OR+Aya+Nakamura+OR+football+star)+Europe+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
    campus: [
      {
        name: "Google News Europe Campus",
        url: "https://news.google.com/rss/search?q=(university+OR+students+OR+campus)+(France+OR+Germany+OR+Spain+OR+Italy+OR+Europe)+when:2d&hl=en-GB&gl=GB&ceid=GB:en",
      },
    ],
  },
  africa: {
    world: [
      { name: "BBC Africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" },
      { name: "Channels TV Nigeria Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCEXGDNclvmg6RW0vipJYsTQ" },
      { name: "SABC News Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UC8yH-uI81UUtEMDsowQyx1g" },
      {
        name: "Google News Africa",
        url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Ethiopia+OR+Morocco)+news+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    sports: [
      {
        name: "Google News South Africa Sports",
        url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-ZA&gl=ZA&ceid=ZA:en",
      },
      {
        name: "Google News Africa Sports",
        url: "https://news.google.com/rss/search?q=(Africa+OR+AFCON+OR+CAF+OR+%22Super+Eagles%22+OR+%22Bafana+Bafana%22+OR+%22Black+Stars%22+OR+Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Morocco)+(football+OR+soccer+OR+athletics+OR+basketball+OR+cricket+OR+rugby+OR+boxing)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    entertainment: [
      {
        name: "Google News Nigeria Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-NG&gl=NG&ceid=NG:en",
      },
      {
        name: "Google News Ghana Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-GH&gl=GH&ceid=GH:en",
      },
      {
        name: "Google News Kenya Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-KE&gl=KE&ceid=KE:en",
      },
      {
        name: "Google News South Africa Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-ZA&gl=ZA&ceid=ZA:en",
      },
      {
        name: "Google News Africa Entertainment",
        url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Afrobeats+OR+Nollywood+OR+Amapiano)+(music+OR+celebrity+OR+movie+OR+actor+OR+singer+OR+album+OR+concert)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    politics: [
      { name: "BBC Africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml" },
      {
        name: "Google News Africa Politics",
        url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Ethiopia+OR+Sudan+OR+%22African+Union%22+OR+ECOWAS)+(president+OR+election+OR+parliament+OR+government+OR+minister+OR+court)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    tech: [
      {
        name: "Google News Africa Tech",
        url: "https://news.google.com/rss/search?q=(Africa+OR+Nigeria+OR+Lagos+OR+Kenya+OR+Nairobi+OR+%22South+Africa%22+OR+Ghana)+(tech+OR+startup+OR+fintech+OR+AI+OR+telecom+OR+cybersecurity)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    genz: [
      {
        name: "Google News Africa Gen Z & Afrobeats",
        url: "https://news.google.com/rss/search?q=(Afrobeats+OR+Amapiano+OR+%22Burna+Boy%22+OR+Wizkid+OR+Davido+OR+Rema+OR+Asake+OR+Tyla+OR+Tems+OR+%22Ayra+Starr%22+OR+Stonebwoy+OR+%22Shatta+Wale%22+OR+%22Black+Sherif%22)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
      {
        name: "Google News Nigeria Entertainment",
        url: "https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
    campus: [
      {
        name: "Google News Africa Campus",
        url: "https://news.google.com/rss/search?q=(university+OR+students+OR+campus+OR+school+OR+WAEC+OR+JAMB+OR+NSFAS+OR+UNILAG+OR+OAU+OR+KNUST)+(Nigeria+OR+Ghana+OR+%22South+Africa%22+OR+Kenya+OR+Africa)+when:2d&hl=en-NG&gl=NG&ceid=NG:en",
      },
    ],
  },
  "middle-east": {
    world: [
      { name: "BBC Middle East", url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml" },
      { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
      { name: "Al Jazeera Video", url: "https://www.youtube.com/feeds/videos.xml?channel_id=UCNye-wNBqNL5ZzHSJj3l8Bg" },
      {
        name: "Google News Middle East",
        url: "https://news.google.com/rss/search?q=(%22Middle+East%22+OR+Dubai+OR+Saudi+OR+Israel+OR+Qatar+OR+Egypt+OR+Lebanon)+news+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    sports: [
      {
        name: "Google News Middle East Sports",
        url: "https://news.google.com/rss/search?q=(%22Saudi+Pro+League%22+OR+%22Al-Hilal%22+OR+%22Al-Nassr%22+OR+%22Abu+Dhabi+GP%22+OR+Qatar+OR+Dubai+OR+UAE+OR+Saudi+OR+Egypt)+(football+OR+soccer+OR+F1+OR+boxing+OR+UFC+OR+tennis+OR+golf+OR+sport)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    entertainment: [
      {
        name: "Google News Middle East Entertainment",
        url: "https://news.google.com/rss/search?q=(%22Middle+East%22+OR+Dubai+OR+%22Abu+Dhabi%22+OR+Saudi+OR+Riyadh+OR+Egypt+OR+Cairo+OR+Lebanon+OR+Beirut+OR+Arab)+(film+OR+cinema+OR+music+OR+singer+OR+concert+OR+festival+OR+actor+OR+celebrity)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    politics: [
      { name: "BBC Middle East", url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml" },
      { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
    ],
    tech: [
      {
        name: "Google News Middle East Tech",
        url: "https://news.google.com/rss/search?q=(Dubai+OR+UAE+OR+Saudi+OR+Riyadh+OR+Qatar+OR+Israel)+(AI+OR+tech+OR+startup+OR+fintech+OR+cyber)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    genz: [
      {
        name: "Google News Middle East Culture",
        url: "https://news.google.com/rss/search?q=(Dubai+OR+Saudi+OR+Egypt+OR+Lebanon+OR+%22Abu+Dhabi%22)+(music+OR+concert+OR+creator+OR+streamer+OR+gaming+OR+rapper)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
    campus: [
      {
        name: "Google News Middle East Campus",
        url: "https://news.google.com/rss/search?q=(university+OR+students+OR+campus)+(Dubai+OR+UAE+OR+Saudi+OR+Qatar+OR+Egypt)+when:2d&hl=en-US&gl=US&ceid=US:en",
      },
    ],
  },
};

const ALL_CATEGORIES = ["world", "sports", "entertainment", "politics", "tech", "genz", "campus"];

const FLUFF_HEADLINE_RE =
  /\b(pied-à-terre|lacquered walls|home decor|interior design|recipe|horoscope|crossword|wordle|gift guide|buying guide|best deals|holiday deals|core rules|warhammer|legions imperialis|might have bluetooth|lost tapes|five decades|a year later|winter choir|choir concert|band concert|school board|pta meeting|traffic alert|road closure|weather forecast|pollen count|county fair|zoning board|division iii|subdivision|obituary)\b/i;

const BETTING_OR_SPAM_HEADLINE_RE =
  /(?:\s*\|\s*(?:mp3|download|audio|lyrics|free)\b)|\b(prediction|betting tips|bet builder|lineups?\s*&\s*odds|\bodds\b|head-to-head|how to watch|where to watch|live stream|what channel|tv channel|parlay|moneyline|point spread|best bets|fantasy football|start 'em|sit 'em|buy\s*&\s*win|shopping festival|news and statistics|market size|genre keyword|box office mojo|connections hint|mp3\s+download|free\s+download|download\s+mp3|zip\s+download|song\s+download|audio\s+download|wav\s+download|lyrics|instrumental|ringtone|fakaza|tooxclusive|naijaloaded|type\s+beat|net\s+worth|coupon|promo\s+code|discount\s+code|giveaway)\b/i;

const NON_ENGLISH_MARKER_RE =
  /\b(le partite|di oggi|il calendario|gli orari|giornata|en vivo|última hora|actualité|nachrichten|futebol|partido de hoy)\b/i;

const SPORTS_TOPIC_RE =
  /(?:\b(?:fc|cf|sc|afc|united|city|rovers|athletic)\b[^\n]{0,30}\bvs\.?\b|\bvs\.?\b[^\n]{0,30}\b(?:fc|cf|sc|afc|united|city|rovers|athletic|clash|derby|highlights|recap|game\s+\d)\b)|\b(premier league|champions league|europa league|nations league|serie a|la liga|bundesliga|super lig|saudi pro league|al-hilal|al-nassr|al ain|kasimpasa|kasımpaşa|göztepe|goztepe|sassuolo|afcon|\bcaf\b|\bfifa\b|\buefa\b|\bnba\b|\bnfl\b|\bmlb\b|\bnhl\b|\bufc\b|\bf1\b|formula 1|grand prix|bafana bafana|super eagles|black stars|kaizer chiefs|orlando pirates|mamelodi sundowns|arsenal|chelsea|liverpool|man utd|manchester united|man city|barcelona|real madrid|quarterback|midfielder|striker|goalkeeper|playoffs|touchdown|wicket|cricket|tennis|boxing|relegation|hat-trick|penalty shootout|ballon d'or|globe soccer|footballer|soccer|goal\.com|espn|supersport|bbc sport|sky sports)\b/i;

const ENTERTAINMENT_TOPIC_RE =
  /\b(actor|actress|singer|rapper|hip-hop|musician|artiste|album|song|single|spotify|grammy|golden globe|golden globes|oscar|oscars|emmy|nollywood|hollywood|afrobeats|amapiano|concert|tour|premiere|box office|netflix|hbo|disney|movie|film|series|showrunner|celebrity|fashion icon|music video|streams|wizkid|burna boy|davido|rema|asake|tyla|tems|ayra starr|stonebwoy|shatta wale|black sherif|funke akindele|patience ozokwor|ini edo|sauti sol|bebe cool|jose chameleone|oprah|sean paul|drake|kendrick|usher|kanye|travis scott|playboi carti|sabrina carpenter|taylor swift|beyonce|rihanna|justin bieber|selena gomez|mindy kaling|harry potter|banksy)\b/i;

const CAMPUS_TOPIC_RE =
  /\b(university|college|campus|high school|students|student|undergraduate|professor|tuition|scholarship|waec|jamb|nsfas|unilag|\boau\b|knust|oxford|cambridge|harvard|\bncaa\b|school ranks|schools)\b/i;

const TECH_TOPIC_RE =
  /\b(ai|artificial intelligence|openai|anthropic|apple|google|microsoft|nvidia|tesla|spacex|android|iphone|cyberattack|ransomware|startup|fintech|crypto|bitcoin|chip|semiconductor|humanoid robot|robotics|software|smartphone|antitrust|earbuds)\b/i;

const POLITICS_TOPIC_RE =
  /\b(president|prime minister|parliament|senate|congress|election|minister|government|sanctions|ceasefire|treaty|diplomat|missile|military|troops|tariff|white house|kremlin|downing street|westminster|african union|ecowas|\bnato\b|supreme court|summit|bill|protest)\b/i;

const REGION_KEYWORDS = {
  africa:
    /\b(africa|african|nigeria|nigerian|lagos|abuja|ghana|ghanaian|accra|south africa|south african|johannesburg|cape town|pretoria|kenya|kenyan|nairobi|ethiopia|morocco|uganda|ugandan|kampala|tanzania|senegal|cameroon|ivory coast|zimbabwe|afrobeats|amapiano|nollywood|afcon|\becowas\b|african union|bafana|super eagles|black stars|kaizer chiefs|unilag|waec|jamb|nsfas|wizkid|burna boy|davido|rema|asake|tyla|tems|ayra starr|stonebwoy|shatta wale|black sherif|funke akindele|patience ozokwor|ini edo|sauti sol|bebe cool|jose chameleone)\b/i,
  "middle-east":
    /\b(middle east|middle-east|saudi|saudi arabia|riyadh|jeddah|uae|emirati|dubai|abu dhabi|qatar|doha|israel|israeli|gaza|palestin|iran|iranian|tehran|iraq|lebanon|beirut|egypt|egyptian|cairo|jordan|kuwait|oman|bahrain|syria|yemen|al-hilal|al-nassr|al ain|al-dawsari)\b/i,
  uk: /\b(uk|u\.k\.|britain|british|england|english|london|manchester|liverpool|birmingham|scotland|wales|welsh|westminster|downing street|nhs|wembley|bbc|prince william|king charles|stonehenge|glastonbury)\b/i,
  europe:
    /\b(europe|european|\beu\b|france|french|paris|germany|german|berlin|afd|spain|spanish|madrid|italy|italian|rome|serie a|sassuolo|turkey|turkish|kasimpasa|kasımpaşa|göztepe|goztepe|ireland|irish|dublin|ukraine|zelensky|lithuania|poland|brussels|eurovision|cannes)\b/i,
  us: /\b(u\.s\.|usa|united states|america|american|washington|white house|congress|senate|trump|biden|new york|los angeles|hollywood|california|texas|florida|miami|nba|nfl|mlb|nhl|ncaa|chargers|harbaugh|golden globe|golden globes|target|wahpeton)\b/i,
};

const SOURCE_REGION_HINTS = {
  africa:
    /\b(bbc africa|modern ghana|3news|pulse nigeria|guardian nigeria|punch|vanguard|the whistler|leadership|galaxy television|timeslive|iol|daily sun|mail & guardian|news24|supersport|citizen digital|techish kenya|uganda media|face2face africa|music in africa|business post nigeria|edugist|album talks|nigeria|ghana|kenya|south africa)\b/i,
  "middle-east": /\b(bbc middle east|al jazeera|gulf news|khaleej|arab news|egypt independent|tradearabia|uae)\b/i,
  uk: /\b(bbc uk|sky news uk|the guardian|the independent|the telegraph|bbc sport)\b/i,
  europe: /\b(bbc europe|irish independent|rte\.ie|france 24|euronews)\b/i,
  us: /\b(espn|today\.com|usa today|xxl mag|google news us|google trends us)\b/i,
};

export function isValidNewsHeadline(headline = "", sourceName = "") {
  const h = String(headline || "").trim();
  const s = String(sourceName || "").trim();
  if (!h || h.length < 24) return false;
  const words = h.replace(/[^\w\s'-]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length < 4) return false;
  if (FLUFF_HEADLINE_RE.test(h)) return false;
  if (BETTING_OR_SPAM_HEADLINE_RE.test(`${h} ${s}`)) return false;
  if (NON_ENGLISH_MARKER_RE.test(h)) return false;
  const nonAsciiLetters = (h.match(/[\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF]/g) || []).length;
  if (nonAsciiLetters > 3) return false;
  return true;
}

export function inferAccurateCategory(item = {}, feedCat = "world") {
  const txt = `${item?.headline || ""} ${item?.summary || ""} ${item?.sourceName || ""}`;
  const isSports = SPORTS_TOPIC_RE.test(txt);
  const isEnt = ENTERTAINMENT_TOPIC_RE.test(txt);
  const isCampus = CAMPUS_TOPIC_RE.test(txt);
  const isTech = TECH_TOPIC_RE.test(txt);
  const isPol = POLITICS_TOPIC_RE.test(txt);

  // Explicit match/league/team sports must NEVER leak into entertainment, politics, tech, or world
  if (isSports) {
    if (feedCat === "campus" && isCampus) return "campus";
    if (feedCat === "genz" && isEnt) return "genz";
    if (feedCat === "world" && /\b(murdered|killed|arrested|convicted|dead)\b/i.test(item?.headline || "")) {
      return "world";
    }
    return "sports";
  }
  if (feedCat === "genz") {
    if (isPol && !isEnt) return "politics";
    if (isCampus && !isEnt) return "campus";
    return isEnt || /\b(rapper|artist|athlete|viral|tiktok|streamer|youtuber)\b/i.test(txt)
      ? "genz"
      : "entertainment";
  }
  if (feedCat === "campus") {
    return isCampus ? "campus" : isPol ? "politics" : isEnt ? "entertainment" : "world";
  }
  if (feedCat === "auto") {
    if (isEnt) return "entertainment";
    if (isCampus) return "campus";
    if (isTech) return "tech";
    if (isPol) return "politics";
    return "world";
  }
  if (isEnt && !isPol) return "entertainment";
  if (isCampus && feedCat !== "politics") return "campus";
  if (feedCat === "entertainment" && isPol && !isEnt) return "politics";
  if (feedCat === "tech" && !isTech && isPol) return "politics";
  return FEED_SOURCES[feedCat] ? feedCat : "world";
}

export function detectRegionsInText(headline = "", summary = "", sourceName = "") {
  const body = `${headline || ""} ${summary || ""}`;
  const textRegions = new Set();
  for (const [reg, re] of Object.entries(REGION_KEYWORDS)) {
    if (re.test(body)) textRegions.add(reg);
  }
  const sourceRegions = new Set();
  for (const [reg, re] of Object.entries(SOURCE_REGION_HINTS)) {
    if (re.test(String(sourceName || ""))) sourceRegions.add(reg);
  }
  return { textRegions, sourceRegions };
}

export function matchesRegionTruth(item = {}, reqRegion = "global") {
  const { textRegions, sourceRegions } = detectRegionsInText(
    item?.headline,
    item?.summary,
    item?.sourceName
  );
  if (reqRegion === "global") {
    return {
      ok: true,
      resolvedRegion:
        textRegions.size === 1 ? Array.from(textRegions)[0] : sourceRegions.size === 1 ? Array.from(sourceRegions)[0] : "global",
    };
  }
  if (textRegions.has(reqRegion)) {
    return { ok: true, resolvedRegion: reqRegion };
  }
  // If headline/summary explicitly points to other region(s) and NOT reqRegion, reject it
  if (textRegions.size > 0) {
    return { ok: false, resolvedRegion: Array.from(textRegions)[0] };
  }
  // No explicit geography in headline: accept only if the outlet itself is native to reqRegion
  if (sourceRegions.has(reqRegion)) {
    return { ok: true, resolvedRegion: reqRegion };
  }
  return { ok: false, resolvedRegion: "global" };
}

export function buildFeedSpecs(reqCat = "all", reqRegion = "global") {
  const specs = [];
  if (reqRegion !== "global" && REGION_CATEGORY_FEEDS[reqRegion]) {
    const table = REGION_CATEGORY_FEEDS[reqRegion];
    if (reqCat !== "all" && table[reqCat]) {
      for (const feed of table[reqCat]) {
        specs.push({ ...feed, cat: reqCat, region: reqRegion });
      }
    } else {
      for (const cat of ALL_CATEGORIES) {
        const list = table[cat] || [];
        if (list[0]) specs.push({ ...list[0], cat, region: reqRegion });
      }
      for (const feed of TRENDS_FEEDS[reqRegion] || []) {
        specs.push({ ...feed, cat: "auto", region: reqRegion });
      }
    }
    return specs;
  }
  const cats = reqCat !== "all" && FEED_SOURCES[reqCat] ? [reqCat] : ALL_CATEGORIES;
  for (const cat of cats) {
    for (const feed of FEED_SOURCES[cat] || []) {
      specs.push({ ...feed, cat, region: "global" });
    }
  }
  if (reqCat === "all") {
    for (const feed of TRENDS_FEEDS.global || []) {
      specs.push({ ...feed, cat: "auto", region: "global" });
    }
  }
  return specs;
}

const CATEGORY_HASHTAGS = {
  world: ["#worldnews", "#breakingnews", "#globalnews", "#newsupdate", "#dailynews"],
  sports: ["#sportsnews", "#highlights", "#sportsshorts", "#athlete", "#breaking"],
  entertainment: ["#celebritynews", "#popculture", "#entertainment", "#musicnews", "#celeb"],
  politics: ["#politics", "#worldpolitics", "#breakingnews", "#government", "#headlines"],
  tech: ["#technews", "#ainews", "#innovation", "#future", "#trendingnow"],
  genz: ["#hiphopnews", "#rapnews", "#genznews", "#popculture", "#musicnews"],
  campus: ["#campusnews", "#schoolnews", "#collegelife", "#studentnews", "#genz"],
};

const STOP_ENTITIES = new Set([
  "The", "This", "That", "After", "Before", "Amid", "Over", "Under", "Inside", "Breaking",
  "World", "Sports", "News", "Politics", "Entertainment", "Watch", "Live", "Why", "How",
  "What", "When", "Where", "Could", "Would", "Should", "First", "New", "Report", "Reports",
  "Reveals", "Says", "Said", "Gets", "Make", "Makes", "Monday", "Tuesday", "Wednesday",
  "Thursday", "Friday", "Saturday", "Sunday", "Google News", "BBC News", "BBC Sport",
  "Reuters", "Associated Press", "ESPN", "CNN", "Euro", "Dollar", "Pound", "Champions",
  "Premier", "League", "World Cup", "United States", "United Kingdom", "Breaking News",
  "Sky News", "Fox News", "The Guardian", "Daily Mail", "New York", "Behind", "Page Six",
  "Al Jazeera", "ANI News", "NBC News", "Ars Technica", "TrueAchievements", "TradingView",
  "Newsday", "Deccan Herald",
]);

const EDGE_ENTITY_STOPWORDS = new Set([
  "the", "see", "can", "for", "right", "you", "how", "why", "behind", "after", "before",
  "amid", "over", "under", "new", "news", "post", "herald", "times", "journal", "six",
  "sport", "sports", "ap", "bbc", "reuters", "al", "jazeera", "ani", "nbc", "cnn", "espn",
  "sky", "ars", "technica", "trueachievements", "tradingview", "newsday", "press", "play",
  "watch", "live", "read", "more", "here", "what", "who", "where", "when", "will", "says",
  "said", "tells", "with", "from", "into", "about", "tries", "save", "his", "her", "free",
  "mother", "woman", "london", "deccan", "global", "invest", "page",
  "in", "on", "at", "to", "by", "of", "as", "is", "are", "was", "were",
  "former", "south", "north", "east", "west", "african", "american", "british",
  "nigerian", "ghanaian", "kenyan", "ugandan", "honoured", "honored", "meets",
  "tribute", "sets", "hits", "leads", "wins", "brings", "clears", "lauds", "urges",
  "laments", "admonishes", "announces", "reveals", "shares", "scores", "drops",
  "gifts", "fears", "calls", "warns", "slams", "takes", "makes", "becomes",
  "state", "city", "county", "province", "region", "tour", "concert", "festival",
  "premiere", "awards", "title", "fans", "star", "stars", "singer", "actor", "rapper",
  "africa", "nigeria", "ghana", "kenya", "uganda", "johannesburg", "lagos", "accra",
  "nairobi", "osun", "ablekuma", "mzansi",
  "first", "last", "next", "second", "third", "golden", "globe", "globes", "nomination",
  "nominations", "oscar", "oscars", "grammy", "grammys", "emmy", "emmys",
  "want", "without", "better", "way", "consider", "build", "around", "lays", "out",
  "media", "test", "zero", "drama", "blueprint", "guard", "roster", "strengthen",
  "commentator", "winter", "games", "olympic", "netflix", "nvidia", "broadcom",
]);

const TOPIC_STOPWORDS = new Set([
  "says", "said", "after", "over", "with", "from", "into", "that", "this", "will", "have",
  "been", "amid", "news", "report", "reports", "update", "live", "watch", "breaking",
  "could", "would", "should", "about", "their", "there", "they", "what", "when", "where",
  "which", "while", "more", "than", "then", "also", "just", "most", "some", "against",
  "during", "first", "latest", "story", "video",
]);

const BANNED_OPENING_RE =
  /^(?:here(?:'s| is)\s+what\s+(?:just\s+)?happened|everyone\s+is\s+talking\s+about|you\s+won(?:'|o)?t\s+believe|breaking\s+news(?:\s+today)?|today\s+we(?:'re|\s+are)\s+(?:talking|looking)\s+(?:about|at)|in\s+shocking\s+news|let(?:'s| us)\s+(?:take\s+a\s+look|dive\s+in)|in\s+a\s+(?:stunning|shocking)\s+turn)[,:.\s-]+/i;

const CLICHE_FILLER_RE =
  /\b(?:only\s+time\s+will\s+tell|everyone\s+is\s+(?:now\s+)?watching\s+(?:closely\s+)?(?:to\s+see\s+)?how\s+this|reminds\s+us\s+all\s+of|comment\s+below|what\s+do\s+you\s+think|stay\s+tuned\s+for\s+more)\b/i;

function extractTopicTokens(headline = "") {
  return String(headline || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !TOPIC_STOPWORDS.has(w));
}

function isSimilarHeadline(a = "", b = "") {
  const normA = String(a || "").toLowerCase().trim();
  const normB = String(b || "").toLowerCase().trim();
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const setA = new Set(extractTopicTokens(normA));
  const setB = new Set(extractTopicTokens(normB));
  if (setA.size === 0 || setB.size === 0) return false;
  let shared = 0;
  for (const tok of setA) if (setB.has(tok)) shared++;
  const jaccard = shared / Math.max(1, setA.size + setB.size - shared);
  const minSize = Math.min(setA.size, setB.size);
  return jaccard >= 0.5 || shared >= 4 || (minSize <= 5 && shared >= 3);
}

function sanitizeNewsBeats(rawBeats = [], headline = "", sourceName = "") {
  const kept = [];
  const prevSets = [];
  const cleanSrc = String(sourceName || "").toLowerCase().trim();
  for (const raw of Array.isArray(rawBeats) ? rawBeats : []) {
    let txt = String(raw?.text || "").replace(/\s+/g, " ").trim();
    txt = txt.replace(BANNED_OPENING_RE, "").trim();
    if (!txt) continue;
    const normTxt = txt.toLowerCase().replace(/[.!?]+$/, "").trim();
    if (cleanSrc && normTxt === cleanSrc) continue;
    if (txt.split(/\s+/).filter(Boolean).length < 4) continue;
    txt = txt.charAt(0).toUpperCase() + txt.slice(1);
    const tokSet = new Set(extractTopicTokens(txt));
    const dup = prevSets.some((prev) => {
      if (tokSet.size === 0 || prev.size === 0) return false;
      let shared = 0;
      for (const tok of tokSet) if (prev.has(tok)) shared++;
      return shared / Math.max(1, tokSet.size + prev.size - shared) >= 0.52;
    });
    if (dup) continue;
    prevSets.push(tokSet);
    kept.push({ ...raw, text: txt });
  }
  const nonFiller = kept.filter((b) => !CLICHE_FILLER_RE.test(b.text));
  const finalBeats = nonFiller.length >= 2 ? nonFiller : kept;
  if (finalBeats.length === 0 && headline) {
    finalBeats.push({ id: "beat-1", text: String(headline).trim() });
  }
  return finalBeats.map((b, idx) => ({
    ...b,
    id: b.id || `beat-${idx + 1}`,
    layout: b.layout || (idx % 2 === 1 ? "split" : "full"),
    transition: "none",
    sfx: b.sfx || (idx === 0 ? "boom" : "none"),
  }));
}

function decodeHtml(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? m[1].trim() : "";
}

function extractRssImage(block) {
  const patterns = [
    /<media:thumbnail[^>]+url=["']([^"']+)["']/i,
    /<media:content[^>]+url=["']([^"']+)["']/i,
    /<enclosure[^>]+url=["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i,
    /<ht:picture>([^<]+)<\/ht:picture>/i,
  ];
  for (const re of patterns) {
    const m = block.match(re);
    if (m?.[1] && /^https?:\/\//i.test(m[1])) return decodeHtml(m[1]);
  }
  const imgTag = block.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i);
  return imgTag?.[1] || "";
}

export function cleanRssHeadline(raw = "") {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .replace(/(?:\s+|(?<=[a-z0-9]))By\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}(?:,\s*[A-Z]{2,8})?\s*$/, "")
    .replace(/\s+[-|]\s*(?:GNA|NAN|AFP|Reuters|AP|BBC|CNN)\s*$/i, "")
    .trim();
}

export function parseRssXml(xml, feedName, category) {
  const items = [];
  const rawXml = String(xml || "");
  for (const m of rawXml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const block = m[1];
    const ytVid = decodeHtml(extractXmlTag(block, "yt:videoId"));
    if (!ytVid) continue;
    const rawTitle = cleanRssHeadline(decodeHtml(extractXmlTag(block, "title")));
    if (!rawTitle || rawTitle.length < 14) continue;
    if (/\b#shorts\b/i.test(rawTitle)) continue;
    const pubDate = decodeHtml(extractXmlTag(block, "published") || extractXmlTag(block, "updated"));
    const ts = pubDate ? Date.parse(pubDate) : NaN;
    const thumbMatch = /<media:thumbnail[^>]+url=["']([^"']+)["']/i.exec(block);
    const heroImageUrl =
      (thumbMatch?.[1] && /^https?:\/\//i.test(thumbMatch[1]) ? decodeHtml(thumbMatch[1]) : "") ||
      `https://i.ytimg.com/vi/${ytVid}/hqdefault.jpg`;
    const authorName = decodeHtml(extractXmlTag(block, "name")) || feedName;
    const rawDesc = decodeHtml(extractXmlTag(block, "media:description")).slice(0, 280);
    const videoUrl = `https://www.youtube.com/watch?v=${ytVid}`;
    items.push({
      category,
      headline: rawTitle,
      sourceName: authorName.replace(/\s+Video$/i, "") || feedName,
      sourceUrl: videoUrl,
      videoRefUrl: videoUrl,
      isVideoFirst: true,
      pubDate,
      pubTimestamp: Number.isNaN(ts) ? Date.now() : ts,
      summary: rawDesc.length >= 28 ? rawDesc : "",
      heroImageUrl,
      isTrending: false,
    });
  }
  for (const m of rawXml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const pubDate = decodeHtml(extractXmlTag(block, "pubDate"));
    const ts = pubDate ? Date.parse(pubDate) : NaN;
    const newsBlock = extractXmlTag(block, "ht:news_item");
    if (newsBlock) {
      const nt = cleanRssHeadline(decodeHtml(extractXmlTag(newsBlock, "ht:news_item_title")));
      const nu = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_url"));
      const ns = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_source"));
      const np = decodeHtml(extractXmlTag(newsBlock, "ht:news_item_picture")) || extractRssImage(block);
      if (nt && nt.length >= 14) {
        items.push({
          category,
          headline: nt,
          sourceName: ns || feedName,
          sourceUrl: nu || decodeHtml(extractXmlTag(block, "link")),
          pubDate,
          pubTimestamp: Number.isNaN(ts) ? Date.now() : ts,
          summary: decodeHtml(extractXmlTag(newsBlock, "ht:news_item_snippet")).slice(0, 280),
          heroImageUrl: np,
          isTrending: true,
        });
        continue;
      }
    }

    const rawTitle = decodeHtml(extractXmlTag(block, "title"));
    if (!rawTitle || rawTitle.length < 14) continue;
    const link = decodeHtml(extractXmlTag(block, "link"));
    const rawDesc = extractXmlTag(block, "description");
    const explicitSource = decodeHtml(extractXmlTag(block, "source"));
    const heroImageUrl = extractRssImage(block);

    let headline = rawTitle;
    let sourceName = explicitSource || feedName;
    const dashIdx = rawTitle.lastIndexOf(" - ");
    if (dashIdx > 18) {
      headline = rawTitle.slice(0, dashIdx).trim();
      if (!explicitSource) sourceName = rawTitle.slice(dashIdx + 3).trim();
    }
    headline = cleanRssHeadline(headline);
    if (!headline || headline.length < 14) continue;

    const isGoogleLinkSoup =
      /<ol|<li|news\.google\.com\/rss\/articles|&nbsp;<font/i.test(rawDesc);
    const decodedDesc = isGoogleLinkSoup ? "" : decodeHtml(rawDesc).slice(0, 280);
    const cleanSummary =
      !decodedDesc ||
      decodedDesc.length < 28 ||
      decodedDesc.toLowerCase() === sourceName.toLowerCase() ||
      decodedDesc.toLowerCase() === `${sourceName.toLowerCase()} see`
        ? ""
        : decodedDesc;

    items.push({
      category,
      headline,
      sourceName,
      sourceUrl: link,
      pubDate,
      pubTimestamp: Number.isNaN(ts) ? Date.now() : ts,
      summary: cleanSummary,
      heroImageUrl,
      isTrending: false,
    });
  }
  return items;
}

export function extractEntities(text = "") {
  const clean = String(cleanRssHeadline(text) || "").replace(/['’]s\b/g, " , ");
  const out = [];
  const seen = new Set();
  const badInnerWordRe =
    /^(?:she|he|they|we|you|over|under|with|from|into|about|for|and|the|this|that|record-setting|taking|fighting|reveals|performs|honoured|honored|according|campuses|murderer|chief|chieftaincy|breaking)$/i;
  for (const m of clean.matchAll(/\b([A-Z][a-zA-Z0-9-]{1,16}(?:\s+(?:de|van|von|al-|El|Mc|O')?[A-Z][a-zA-Z0-9-]{1,16}){1,2})\b/g)) {
    let words = m[1].trim().split(/\s+/);
    while (words.length > 0 && EDGE_ENTITY_STOPWORDS.has(words[0].toLowerCase())) words.shift();
    while (words.length > 0 && EDGE_ENTITY_STOPWORDS.has(words[words.length - 1].toLowerCase())) words.pop();
    if (words.length < 2) continue;
    if (words.some((w) => badInnerWordRe.test(w))) continue;
    const name = words.join(" ");
    if (STOP_ENTITIES.has(name) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out.slice(0, 3);
}

async function resolveWikiPortrait(name) {
  const headers = {
    "User-Agent": "QAB-NewsStudio/1.0 (https://github.com/alqabid/QAB)",
    Accept: "application/json",
  };
  try {
    const c1 = new AbortController();
    const t1 = setTimeout(() => c1.abort(), 3500);
    const sRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(name)}&srlimit=1&format=json`,
      { headers, signal: c1.signal }
    );
    clearTimeout(t1);
    if (!sRes.ok) return null;
    const sData = await sRes.json();
    const title = sData?.query?.search?.[0]?.title;
    if (!title) return null;

    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 3500);
    const pRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`,
      { headers, signal: c2.signal }
    );
    clearTimeout(t2);
    if (!pRes.ok) return null;
    const sum = await pRes.json();
    const desc = String(sum.description || "");
    if (
      /\b(newspaper|news agency|television network|website|magazine|publication|broadcasting|currency|banknote|calendar year|day of the week|disambiguation|month of the year|unit of)\b/i.test(
        desc
      )
    ) {
      return null;
    }
    const imageUrl = sum?.thumbnail?.source || sum?.originalimage?.source || "";
    if (!imageUrl) return null;
    return {
      name,
      role: desc.slice(0, 44),
      imageUrl,
    };
  } catch {
    return null;
  }
}

export function buildViralHashtags(category, entities = [], headline = "") {
  const base = new Set(["#shorts", "#viral", "#trending", ...(CATEGORY_HASHTAGS[category] || CATEGORY_HASHTAGS.world)]);
  for (const e of entities) {
    const token = String(e || "").replace(/[^a-zA-Z0-9\s]/g, "").trim().split(/\s+/).slice(0, 2).join("");
    if (token.length >= 2) base.add(`#${token}`);
  }
  for (const kw of (String(headline).match(/\b[A-Z][a-z]{3,13}\b/g) || []).slice(0, 3)) {
    if (!STOP_ENTITIES.has(kw)) base.add(`#${kw}`);
  }
  base.add("#fyp");
  return Array.from(base).slice(0, 12);
}

function stripJsonFences(text) {
  return String(text || "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function callOpenAiJson({ url, apiKey, model, systemPrompt, userPrompt }) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 20_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        max_tokens: 1800,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: c.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content;
    return raw ? JSON.parse(stripJsonFences(raw)) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function callFreeLlmServerless({ systemPrompt, userPrompt }) {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const data = await callOpenAiJson({
      url: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      model: "llama-3.3-70b-versatile",
      systemPrompt,
      userPrompt,
    });
    if (data) return { data, provider: "groq:llama-3.3-70b" };
  }
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 16_000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
            generationConfig: { temperature: 0.7 },
          }),
          signal: c.signal,
        }
      );
      clearTimeout(t);
      if (res.ok) {
        const g = await res.json();
        const txt = g?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt) return { data: JSON.parse(stripJsonFences(txt)), provider: "gemini:2.5-flash" };
      }
    } catch {}
  }
  const orKey = process.env.OPENROUTER_API_KEY?.trim();
  if (orKey) {
    for (const model of [
      "google/gemma-4-31b-it:free",
      "meta-llama/llama-3.3-70b-instruct:free",
      "openrouter/free",
    ]) {
      const data = await callOpenAiJson({
        url: "https://openrouter.ai/api/v1/chat/completions",
        apiKey: orKey,
        model,
        systemPrompt,
        userPrompt,
      });
      if (data) return { data, provider: `openrouter:${model}` };
    }
  }
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    for (const model of ["Qwen/Qwen4-35B-A3B", "Qwen/Qwen3.8-27B"]) {
      const data = await callOpenAiJson({
        url: "https://router.huggingface.co/v1/chat/completions",
        apiKey: hfToken,
        model,
        systemPrompt,
        userPrompt,
      });
      if (data) return { data, provider: `huggingface:${model}` };
    }
  }
  return null;
}

export async function GET(request) {
  if (!verifySessionRequest(request)) {
    return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
  }
  try {
    const url = new URL(request.url);
    const reqCat = (url.searchParams.get("category") || "all").trim().toLowerCase();
    const rawRegion = (url.searchParams.get("region") || "global").trim().toLowerCase();
    const reqRegion = REGION_CATEGORY_FEEDS[rawRegion] ? rawRegion : "global";
    const reqStyle = (url.searchParams.get("style") || "").trim().toLowerCase();
    const cats =
      reqCat !== "all" && FEED_SOURCES[reqCat] ? [reqCat] : ALL_CATEGORIES;

    const feedSpecs = buildFeedSpecs(reqCat, reqRegion);
    const xFeedSpecs = await buildXNewsFeedSpecs(reqRegion, reqCat).catch(() => []);
    for (const xf of xFeedSpecs) {
      feedSpecs.push(xf);
    }

    const jobs = feedSpecs.map((feed) =>
      (async () => {
        try {
          const c = new AbortController();
          const t = setTimeout(() => c.abort(), 5000);
          const res = await fetch(feed.url, {
            headers: { "User-Agent": "Mozilla/5.0 (compatible; QAB-NewsScout/1.0)" },
            signal: c.signal,
          });
          clearTimeout(t);
          if (!res.ok) return [];
          return parseRssXml(await res.text(), feed.name, feed.cat).map((it) => ({
            ...it,
            feedCat: feed.cat,
            region: feed.region,
            isXTrend: Boolean(feed.isXTrend),
            xTrendTopic: feed.xTrendTopic || "",
          }));
        } catch {
          return [];
        }
      })()
    );

    const all = (await Promise.all(jobs)).flat();
    all.sort((a, b) => {
      const xDiff = (b.isXTrend ? 1 : 0) - (a.isXTrend ? 1 : 0);
      if (xDiff !== 0) return xDiff;
      const vfDiff = (b.isVideoFirst ? 1 : 0) - (a.isVideoFirst ? 1 : 0);
      if (vfDiff !== 0) return vfDiff;
      const tDiff = (b.isTrending ? 1 : 0) - (a.isTrending ? 1 : 0);
      if (tDiff !== 0) return tDiff;
      return (b.pubTimestamp || 0) - (a.pubTimestamp || 0);
    });

    const now = Date.now();
    const collectFresh = (maxAgeMs) => {
      const seen = new Set();
      const out = [];
      for (const item of all) {
        if (item.pubTimestamp && now - item.pubTimestamp > maxAgeMs) continue;
        if (!isValidNewsHeadline(item.headline, item.sourceName)) continue;
        const inferredCat = inferAccurateCategory(item, item.feedCat || item.category);
        let finalCat = inferredCat;
        if (reqCat !== "all") {
          if (reqCat === "genz" && inferredCat === "entertainment" && item.feedCat === "genz") {
            finalCat = "genz";
          } else if (inferredCat !== reqCat) {
            continue;
          }
        }
        const regCheck = matchesRegionTruth(item, reqRegion);
        if (!regCheck.ok) continue;

        const k = item.headline.toLowerCase().trim();
        const id = `wn_${crypto.createHash("sha1").update(k).digest("hex").slice(0, 10)}`;
        if (seen.has(k) || out.some((prev) => isSimilarHeadline(prev.headline, item.headline))) continue;
        seen.add(k);
        out.push({
          ...item,
          category: finalCat,
          region: regCheck.resolvedRegion || reqRegion,
          id,
        });
      }
      return out;
    };

    let deduped = collectFresh(24 * 3600 * 1000);
    if (deduped.length < 3) {
      deduped = collectFresh(36 * 3600 * 1000);
    }

    // Interleave categories evenly when scanning "all" (for both global and regional views)
    const picks = [];
    if (reqCat === "all") {
      const byCat = Object.fromEntries(cats.map((c) => [c, deduped.filter((x) => x.category === c)]));
      let r = 0;
      while (picks.length < 12 && r < 6) {
        let any = false;
        for (const c of cats) {
          if (byCat[c][r] && picks.length < 12) {
            picks.push(byCat[c][r]);
            any = true;
          }
        }
        if (!any) break;
        r++;
      }
      if (picks.length < 12) {
        const pickedIds = new Set(picks.map((p) => p.id));
        for (const it of deduped) {
          if (!pickedIds.has(it.id) && picks.length < 12) picks.push(it);
        }
      }
    } else {
      picks.push(...deduped.slice(0, 12));
    }

    // Resolve Wikipedia portraits cleanly in parallel for named entities across picks
    const stories = await Promise.all(
      picks.map(async (item) => {
        let entities = extractEntities(item.headline);
        if (entities.length === 0 && item.summary) {
          entities = extractEntities(item.summary);
        }
        const portraits = (await Promise.all(entities.slice(0, 2).map((n) => resolveWikiPortrait(n)))).filter(
          Boolean
        );
        const hashtags = buildViralHashtags(item.category, entities, item.headline);
        const cleanHead = item.headline;
        const cleanSum = String(item.summary || "").trim();
        const useSum = cleanSum.length > 24 && !isSimilarHeadline(cleanHead, cleanSum);
        const rawBeats = [
          {
            id: "beat-1",
            layout: "full",
            text: `${cleanHead}.`,
            speakerName: portraits[0]?.name || "",
            speakerRole: portraits[0]?.role || item.sourceName || "",
            subjects: portraits.slice(0, 1),
            transition: "none",
            sfx: "boom",
          },
          ...(useSum
            ? [
                {
                  id: "beat-2",
                  layout: "split",
                  text: cleanSum.slice(0, 185),
                  speakerName: portraits[1]?.name || portraits[0]?.name || "",
                  speakerRole: portraits[1]?.role || portraits[0]?.role || item.sourceName || "",
                  subjects: portraits.slice(0, 2),
                  transition: "none",
                  sfx: "none",
                },
              ]
            : []),
        ];
        const itemStyle =
          reqStyle === "genz-culture" || item.category === "genz" || item.category === "campus"
            ? "genz-culture"
            : reqStyle || "tabloid-brief";
        return {
          id: item.id,
          category: item.category,
          region: item.region || reqRegion,
          newsStyle: itemStyle,
          headline: cleanHead,
          hookHeadline: cleanHead.toUpperCase().slice(0, 56),
          viralTitle: `${cleanHead.slice(0, 82)} #shorts`,
          summary: cleanSum || cleanHead,
          sourceName: item.sourceName,
          sourceUrl: item.sourceUrl,
          videoRefUrl: item.videoRefUrl || "",
          isVideoFirst: Boolean(item.isVideoFirst),
          pubDate: item.pubDate,
          isTrending: Boolean(item.isTrending || item.isXTrend),
          isXTrend: Boolean(item.isXTrend),
          xTrendTopic: item.xTrendTopic || "",
          createdAt: new Date().toISOString(),
          heroImageUrl: item.heroImageUrl || portraits[0]?.imageUrl || "",
          subjects: portraits,
          hashtags,
          youtubeDescription: `${cleanHead}\n\nReported via ${item.sourceName}.\n\n${hashtags.join(" ")}`,
          beats: sanitizeNewsBeats(rawBeats, cleanHead, item.sourceName),
          status: "PENDING",
          youtubeUrl: "",
        };
      })
    );

    return jsonResponse({ stories, fetchedAt: new Date().toISOString() }, 200);
  } catch (err) {
    console.error("[api/news GET]", err);
    return jsonResponse({ error: err?.message || "Live news scan failed." }, 500);
  }
}

export async function POST(request) {
  if (!verifySessionRequest(request)) {
    return jsonResponse({ error: "Session locked. Unlock with your access key." }, 401);
  }
  try {
    const body = await request.json();
    const story = body?.story || {};
    const headline = String(story.headline || "").trim();
    if (!headline) {
      return jsonResponse({ error: "Missing news story headline." }, 400);
    }
    const category = FEED_SOURCES[story.category] ? story.category : "world";
    const resolvedStyle = String(body?.newsStyle || story.newsStyle || "").trim().toLowerCase() || (category === "genz" || category === "campus" ? "genz-culture" : "tabloid-brief");
    const subjects = Array.isArray(story.subjects) ? story.subjects : [];
    const hashtagsBase = buildViralHashtags(
      category,
      subjects.map((s) => s.name),
      headline
    );

    const toneIntro =
      resolvedStyle === "genz-culture"
        ? "GEN Z CULTURE DESK (Complex / RapTV / Bleacher Report / Pubity pace): crisp, high-energy everyday speech for rappers, athletes, musicians & students — zero stiff anchor clichés and zero forced slang."
        : "concise, high-impact broadcast news producer (The Sun / Sky News Shorts style) for QAB (@qabid1).";
    const systemPrompt = `You are a ${toneIntro}
Write a straightforward, punchy 20-35 second news Short based ONLY on verified facts provided.
STRICT RULES:
0. STRICT FACTUAL ACCURACY: Every person, country, score, quote, number, and claim MUST come strictly from the Headline, Details, and Source below — NEVER invent statistics, quotes, outcomes, or unverified background facts.
1. START DIRECTLY WITH THE NEWS FACT AT SECOND 0: Beat 1 must state WHO did WHAT immediately. NEVER start with meta-intros ("Here is what happened", "You won't believe", "Everyone is talking about", "Breaking news today", "Today we look at").
2. ZERO REPETITION ACROSS BEATS: Every beat MUST deliver NEW information (Beat 1 = core lead fact; Beat 2 = exact quote, trigger, or key figure response; Beat 3+ = concrete impact or next step). NEVER rephrase Beat 1 in Beat 2. NEVER pad with clichés ("only time will tell", "everyone is watching", "comment below").
3. VIDEO QUERY PER BEAT: For EVERY beat, set "videoQuery" to a 3-6 word query naming the EXACT PERSON in that beat's "text" plus the news event/interview (e.g., "Travis Scott Odyssey Golden Globe interview", NEVER just a movie or award name without the person). Keep narration focused on what is happening to that person/topic.
4. Return strict JSON ONLY with: { "hookHeadline": string, "viralTitle": string (<= 90 chars ending with #shorts), "summary": string, "hashtags": string[], "videoQueries": string[], "beats": [{ "id": string, "text": string, "layout": "full"|"split", "videoQuery": string, "speakerName": string, "speakerRole": string, "subjectNames": string[], "visualPrompt": string }] }`;

    const userPrompt = `Category: ${category}
Headline: ${headline}
Source: ${story.sourceName || "Global News"}
Details: ${story.summary || headline}
Named People In Story: ${subjects.map((s) => `${s.name}${s.role ? ` (${s.role})` : ""}`).join(", ") || "None"}`;

    const llm = await callFreeLlmServerless({ systemPrompt, userPrompt });
    if (!llm?.data || !Array.isArray(llm.data.beats)) {
      return jsonResponse(
        {
          story: {
            ...story,
            hashtags: hashtagsBase,
            provider: "deterministic-fallback",
          },
        },
        200
      );
    }

    const d = llm.data;
    const rawBeats = d.beats.slice(0, 4).map((b, i) => {
      const names = Array.isArray(b.subjectNames) ? b.subjectNames : [];
      const matched = [];
      for (const n of names) {
        const hit = subjects.find((s) => s.name.toLowerCase() === String(n).toLowerCase());
        if (hit) matched.push(hit);
      }
      if (matched.length === 0 && subjects.length > 0) {
        matched.push(subjects[i % subjects.length]);
      }
      return {
        id: b.id || `beat-${i + 1}`,
        layout: b.layout === "split" || i % 2 === 1 ? "split" : "full",
        text: String(b.text || "").trim() || headline,
        speakerName: String(b.speakerName || matched[0]?.name || "").trim(),
        speakerRole: String(b.speakerRole || matched[0]?.role || "").trim(),
        subjects: matched.slice(0, 2),
        visualPrompt: String(b.visualPrompt || headline).trim(),
        transition: "none",
        sfx: i === 0 ? "boom" : "none",
      };
    });
    const mappedBeats = sanitizeNewsBeats(rawBeats, headline, story.sourceName);
    const videoQueries = Array.isArray(d.videoQueries)
      ? d.videoQueries.map((q) => String(q || "").trim()).filter(Boolean).slice(0, 3)
      : [];

    const hashtags = Array.from(
      new Set([
        ...(Array.isArray(d.hashtags)
          ? d.hashtags.map((h) => (String(h).startsWith("#") ? String(h) : `#${h}`))
          : []),
        ...hashtagsBase,
      ])
    ).slice(0, 12);

    return jsonResponse(
      {
        story: {
          ...story,
          hookHeadline: String(d.hookHeadline || story.hookHeadline || headline).toUpperCase().slice(0, 60),
          viralTitle: String(d.viralTitle || story.viralTitle || `${headline.slice(0, 80)} #shorts`).slice(0, 95),
          summary: String(d.summary || story.summary || headline).slice(0, 240),
          hashtags,
          videoQueries,
          youtubeDescription: `${headline}\n\n${d.summary || story.summary || ""}\n\n${hashtags.join(" ")}`,
          beats: mappedBeats,
          provider: llm.provider,
        },
      },
      200
    );
  } catch (err) {
    console.error("[api/news POST]", err);
    return jsonResponse({ error: err?.message || "Failed to write viral news script." }, 500);
  }
}
