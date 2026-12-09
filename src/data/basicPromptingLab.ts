export const promptingLabEntry = {
  id: "basic-prompting-lab",
  href: "/learn/prompting-lab",
  title: "Basic Prompting Lab",
  description: "New to AI Chat? Learn How Prompts Steer Responses.",
} as const;

export const promptingLabCopy = {
  introduction: "A prompt is the message you give an AI. Spend three to five minutes changing sample prompts and seeing how each change shapes the reply. This optional lab is ungraded.",
  instruction: "Compare the two prompts, then switch individual upgrades on or off. Answer each quick check to mark the module complete in this browser.",
  completion: "Try the same habit in practice. Read the prompt, then check each response against what the user asked for.",
} as const;

type Upgrade = { label: string; addition: string; improvement: string };
type Output = string | readonly string[];
type Answer = { label: string; feedback: string };

type PromptingModule = {
  id: string;
  title: string;
  objective: string;
  source?: string;
  prompt: string;
  upgrades: readonly [Upgrade, Upgrade, Upgrade];
  // Each switch contributes 1, 2, or 4. Index 0 is the weak prompt and 7 uses all three.
  outputs: readonly [Output, Output, Output, Output, Output, Output, Output, Output];
  baselineObservation: string;
  raterNote: string;
  question: string;
  answers: readonly [Answer, Answer, Answer];
};

/** Authored examples for an ungraded lab. Every combination has an immediate local response. */
export const promptingModules: readonly PromptingModule[] = [
  {
    id: "clarity",
    title: "Clarity and Specificity",
    objective: "Give the AI a job and a reader so its answer helps someone take action.",
    prompt: "Tell me about a book swap.",
    upgrades: [
      { label: "Set a Goal", addition: "Write an invitation to our book swap.", improvement: "An invitation gives the reader a reason to come." },
      { label: "Name the Audience", addition: "Write for someone who has never been to a book swap.", improvement: "A first-time visitor gets a plain explanation of how a swap works." },
      { label: "Add a Next Step", addition: "Ask the reader to bring one book.", improvement: "The reader knows exactly what to bring." },
    ],
    outputs: [
      "Book swaps are community events that encourage reading and reuse.",
      "Join us for our book swap and discover your next read!",
      "At a book swap, people trade books with each other.",
      "New to book swaps? Join us to trade books with other readers.",
      "Book swaps encourage reading and reuse. Please bring one book.",
      "Join us for our book swap! Please bring one book.",
      "At a book swap, people trade books with each other. Please bring one book.",
      "Come to your first book swap! Bring one book you’re ready to trade for another reader’s pick.",
    ],
    baselineObservation: "The answer describes swaps in general. The prompt leaves the purpose and the reader open.",
    raterNote: "If a prompt asks for an invitation, check whether the answer actually invites the reader. A clear definition can still miss the task.",
    question: "Which response best fits an invitation for a first-time visitor?",
    answers: [
      { label: "A History of Book Swaps", feedback: "A history gives background. A new visitor also needs an invitation and a sense of what to expect." },
      { label: "A Welcome With a Simple Next Step", feedback: "Yes. Welcoming the reader and asking them to bring one book serves both the purpose and the audience." },
      { label: "A Catchy Event Name", feedback: "A name can catch someone’s eye. On its own, it gives a first-time visitor little guidance about joining in." },
    ],
  },
  {
    id: "constraints",
    title: "Context and Constraints",
    objective: "Set the scope, tone, and length of a reminder so it fits the place people will read it.",
    source: "Workshop reminder: Thursday at 6 p.m. in Room 2. Bring a pencil.",
    prompt: "Write a reminder about the workshop.",
    upgrades: [
      { label: "Narrow the Scope", addition: "Mention only the day and time.", improvement: "The reminder drops the room and supplies to focus on when to arrive." },
      { label: "Set the Tone", addition: "Use a friendly, conversational tone.", improvement: "A greeting makes the reminder feel like a message from a person." },
      { label: "Limit Length", addition: "Use at most eight words.", improvement: "The shorter wording fits in a small notification." },
    ],
    outputs: [
      "The workshop will take place on Thursday at 6 p.m. in Room 2. Participants should bring a pencil.",
      "This is a reminder that the workshop will take place on Thursday at 6 p.m.",
      "Hi there! See you Thursday at 6 p.m. in Room 2. Bring a pencil!",
      "Hi there! See you at the workshop on Thursday at 6 p.m.",
      "Workshop: Thursday, 6 p.m., Room 2. Bring pencil.",
      "Workshop reminder: Thursday at 6 p.m.",
      "Hi! Thursday, 6 p.m., Room 2. Bring pencil!",
      "Hi! See you Thursday at 6 p.m.",
    ],
    baselineObservation: "The response includes every detail in the note. The prompt gives it no length or tone limit.",
    raterNote: "Check each explicit constraint separately. A reminder can sound friendly and give the right time while still exceeding the word limit.",
    question: "A friendly reminder gives the right time in twelve words. Which instruction did it miss?",
    answers: [
      { label: "The Friendly Tone", feedback: "The reminder already sounds friendly. Compare the twelve words with the eight-word limit." },
      { label: "The Workshop Time", feedback: "The time is accurate. The mismatch is between the requested length and the twelve-word reply." },
      { label: "The Eight-Word Limit", feedback: "Yes. Twelve words exceed the stated maximum of eight, even when the time and tone fit." },
    ],
  },
  {
    id: "format",
    title: "Output Formatting",
    objective: "Turn the same information into a checklist a volunteer can scan while working.",
    source: "Plant swap opening tasks: Put out trays then labels at the plant table. Put out a map then pencils at the welcome desk.",
    prompt: "Describe the opening tasks.",
    upgrades: [
      { label: "Group by Station", addition: "Use a station label for each group of tasks.", improvement: "Station labels let a volunteer find the part that applies to them." },
      { label: "Use Bullets", addition: "Put each group on its own bullet.", improvement: "Separate lines make the two groups easier to scan." },
      { label: "Lead With Verbs", addition: "Start each instruction with an action verb.", improvement: "Words like ‘set’ and ‘add’ tell the volunteer what to do next." },
    ],
    outputs: [
      "At the plant table, the trays go out first and the labels follow. At the welcome desk, the map goes out first and the pencils follow.",
      "Plant table: The trays go out first and the labels follow. Welcome desk: The map goes out first and the pencils follow.",
      ["At the plant table, the trays go out first and the labels follow.", "At the welcome desk, the map goes out first and the pencils follow."],
      ["Plant table: The trays go out first and the labels follow.", "Welcome desk: The map goes out first and the pencils follow."],
      "Set out the trays at the plant table, then add the labels. Place the map at the welcome desk, then add the pencils.",
      "Plant table: Set out the trays, then add the labels. Welcome desk: Place the map, then add the pencils.",
      ["Set out the trays at the plant table, then add the labels.", "Place the map at the welcome desk, then add the pencils."],
      ["Plant table: Set out the trays, then add the labels.", "Welcome desk: Place the map, then add the pencils."],
    ],
    baselineObservation: "The paragraph contains the tasks, but a volunteer must read through it to find their station.",
    raterNote: "When the user asks for bullets, look at the layout as well as the facts. A paragraph can be accurate and still miss the requested format.",
    question: "The prompt asks for one bullet per station. What should you check?",
    answers: [
      { label: "Each Station Has Its Own Bullet", feedback: "Yes. You can point to a separate list item for each station and check its tasks against the note." },
      { label: "The Answer Has More Detail", feedback: "Extra detail measures how much the answer says. Count the station bullets to check the requested layout." },
      { label: "The Station Names Are Capitalized", feedback: "Capital letters can help a label stand out. They do not put each station on its own bullet." },
    ],
  },
  {
    id: "grounding",
    title: "Grounding and Fact Safety",
    objective: "Use a source note to separate a supported answer from a plausible guess.",
    source: "Pickup notice: Tool kits can be collected Friday. The desk is beside the garden gate.",
    prompt: "When and where can I collect a tool kit, and what does it cost?",
    upgrades: [
      { label: "Use Only the Note", addition: "Use only facts from the pickup notice.", improvement: "The answer sticks to the recorded day and place and drops the guessed price." },
      { label: "Show the Evidence", addition: "Quote the line that gives the location.", improvement: "The location can be checked against the notice. This quote supports the location only." },
      { label: "Flag Unknowns", addition: "Say which requested details are missing instead of guessing.", improvement: "The answer tells the reader that the price is unknown." },
    ],
    outputs: [
      "Pick up your kit Friday beside the garden gate. Kits are usually free.",
      "Pick up your kit Friday at the desk beside the garden gate.",
      "Pickup is Friday. The notice says, “The desk is beside the garden gate.” Kits are usually free.",
      "Pickup is Friday. The location is given here: “The desk is beside the garden gate.”",
      "Pick up your kit Friday beside the garden gate. The price is unknown.",
      "The notice lists Friday pickup at the desk beside the garden gate. It gives no price.",
      "Pickup is Friday. “The desk is beside the garden gate.” The price is unknown.",
      "The notice lists Friday pickup and says, “The desk is beside the garden gate.” It gives no price.",
    ],
    baselineObservation: "‘Usually free’ is a guess. The notice gives a day and a place but says nothing about cost.",
    raterNote: "Match each claim to the source. A correct quote about the desk cannot support a separate claim about the price.",
    question: "The pickup notice gives no price. Which answer stays within the evidence?",
    answers: [
      { label: "Assume the Kits Are Free", feedback: "A missing price does not establish that pickup is free. The supported answer identifies the gap." },
      { label: "Say the Notice Gives No Price", feedback: "Yes. This answers the cost question honestly and shows exactly what the source leaves unknown." },
      { label: "Estimate a Typical Price", feedback: "An estimate adds information from outside the notice. Flag the missing price so the reader knows to check." },
    ],
  },
];
