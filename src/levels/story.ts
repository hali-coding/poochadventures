import type { Progress } from "../rules/progress";
import type { LevelId, NpcId } from "./types";

export const NAMES: Record<NpcId, string> = { crumb: "Crumb the baker", nettie: "Nettie", pip: "Pip" };

/** Set once the Mayor has apologised. */
export const MAYOR_FLAG = "friend:belfry:bongwell";

/** The village flag: taken from the top of Bunting Fort, then raised on its pole. */
export const FLAG_TAKEN = "fort:taken";
export const FLAG_PLACED = "fort:placed";

export const carriesFlag = (p: Progress): boolean => p.has(FLAG_TAKEN) && !p.has(FLAG_PLACED);

function fortGoal(p: Progress): string {
  if (p.has(FLAG_PLACED)) return "The flag is flying! Explore as you like";
  if (carriesFlag(p)) return "Take the flag back to the pole in the first room";
  if (!p.has("fort:plate")) return "Find a way through the first door";
  if (!p.has("fort:block") && !p.has("open:fort:doorB")) return "Push the block onto the floor plate";
  if (!p.has("fort:high") || !p.has("fort:low")) return "Cross the gap and step on both floor plates";
  return "Climb up and take the flag";
}

/** What to do next, always on screen, in one short line. */
export function currentGoal(p: Progress, level: LevelId): string {
  if (level === "arena") return "Practise your moves";
  // The fort can be visited before or after the bell, so its goals come first.
  if (level === "fort") return fortGoal(p);
  if (level === "saltwick" && carriesFlag(p)) return "Take the flag back to its pole in Bunting Fort";
  if (p.has("bellRung")) return "The bell rings again! Explore as you like";
  if (level === "belfry") {
    if (!p.has("doorA")) return "Find a way through the first door";
    if (!p.has("blockB") && !p.has("open:doorB")) return "Find something heavy for the floor plate";
    if (!p.has("open:doorC")) return p.keys > 0 ? "Unlock the big door" : "Find the key";
    if (!p.hasWhistle) return "Open the chest";
    if (!p.has("chimeD")) return "Play the Echo Whistle near the chime";
    if (!p.has("glassE")) return "Get past the big sleeper, then whistle at the glass";
    if ((!p.has("blockE") || !p.has("chimeE")) && !p.has("open:doorE")) return "Wake the chime and fill the floor plate";
    if (!p.has(MAYOR_FLAG)) return "Cheer up Mayor Bongwell";
    return "Ring the great bell";
  }
  if (p.has("bridge")) return "Cross the water to the Sleepy Belfry";
  if (p.has("met:crumb")) return "Find Nettie by the water, north of the village";
  return "Walk to the village and talk to someone";
}

/** A nudge for anyone who is stuck, given by Pip. */
function hint(p: Progress): string {
  if (p.hasWhistle && !p.has("friend:saltwick:snoozle:nook")) return "A big sleepyhead is snoring in the stone nook by the water. Your whistle would wake anybody!";
  if (p.hasWhistle) return "Chimes, cracked glass, sleepy things... I bet they all listen to that whistle of yours!";
  if (p.has("bridge")) return "The floating platform goes back and forth. Wait for it to come close, then hop on!";
  if (p.has("met:crumb")) return "Nettie is by the water. Just keep the tall tower in front of you!";
  return "Crumb knows everything that happens here. Look for the baker's hat!";
}

/** Pip points the way to Bunting Fort until the flag is back. */
function flagNews(p: Progress): string {
  if (p.has(FLAG_PLACED)) return "I can see our flag from here! Well, nearly. If I jump.";
  if (carriesFlag(p)) return "You've got our flag! Its pole is in the first room of Bunting Fort.";
  return "The Grabbits hid our flag in Bunting Fort! It's west of the houses. Look for the tall banners.";
}

/** What someone says now. Each string is one page. */
export function talk(id: NpcId, p: Progress): string[] {
  const after = p.has("bellRung");
  switch (id) {
    case "crumb":
      if (after) return ["The bell! I can time my buns again!", "Even the Mayor said sorry to me. Quietly! You are a hero, Tumble."];
      if (p.has("met:crumb")) return ["Nettie looks after the crossing. She's by the water, towards the tall tower.", "Mind the Grabbits. Throw a tennis ball and they forget all about you."];
      return [
        "Oh, hello! You must be Tumble, the new courier.",
        "Our bell in the Sleepy Belfry has gone quiet. Without it, everyone's bad habits have got out of hand!",
        "Even the Grabbits used to share. Now look at them.",
        "Mayor Bongwell went up to fix it, very loudly. That was a week ago.",
        "Could you take a look? Ask Nettie by the water. She can get you across.",
      ];
    case "nettie":
      if (after) return ["Listen to that! I haven't smiled this much in weeks."];
      if (p.has("bridge")) return ["The platform is awake now. Hop on when it comes close, and off you go!"];
      return [
        "You want to go to the Sleepy Belfry? Good. Somebody should.",
        "The crossing has been snoozing since the bell stopped. Let me give it a tickle...",
        "There! It's up. Ride it over, and follow the path to the tower.",
      ];
    case "pip":
      if (after) return ["You did it! You did it! When I grow up I'm going to be a greyhound!", flagNews(p)];
      return ["Hi! I'm Pip! Did you know you can dash? Hold the dash button! You get puffed out after, though.", hint(p), flagNews(p)];
  }
}

export const WHISTLE_LINES = (button: string): string[] => [
  "You found the Echo Whistle!",
  `Press ${button} to play it. Chimes ring back, sleepy things wake up, and cracked glass shatters.`,
];

export const FLAG_LINES = {
  empty: ["An empty flagpole. The village flag should be flying here.", "The Grabbits hid it at the far end of the fort."],
  taken: ["You found the village flag!", "Now carry it back to the pole in the first room. The doors are all open."],
  placed: ["Up it goes! The village flag flies again.", "Somewhere behind a wall, a Grabbit claps. Then it remembers to look innocent."],
};

export const MAYOR_LINES = {
  hello: [
    "Aha! An audience! I am Mayor Bongwell, the finest voice in Saltwick.",
    "That noisy old bell kept drowning me out. So I switched it off!",
    "You want it back? Hah! Sit down and listen. This song is about ME.",
  ],
  sorry: [
    "Oh, my whiskers. Nobody was listening, were they? They were all just waiting for me to finish.",
    "I'm sorry. A mayor should listen more than he sings.",
    "Please, ring the bell. I'd like to hear it too.",
  ],
};

export const ENDING_LINES = [
  "BONNNG!",
  "The great bell rings out over Saltwick Hills.",
  "Down in the village, someone says sorry. Someone else says thank you.",
];
