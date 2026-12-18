/** Public, fictional walkthroughs for the written justification lessons. */
export const rationaleExamples = [
  {
    title: "Volunteer pickup notice",
    task: "Write one sentence giving the pickup day and room. Use the room name from the register and leave out a greeting.",
    source: "The final pickup register says Thursday in Cedar Room.",
    responseA: "Pick up your volunteer kit Thursday in Cedar Room.",
    responseB: "Hello, volunteers! Pick up your volunteer kit Friday in Cedars Room.",
    min: 2, max: 4,
    passing: [
      { text: "Response A correctly gives Thursday and Cedar Room, matching the final register.", note: "Verify the preferred reply against the evidence." },
      { text: "Response B says Friday and changes Cedar Room to Cedars Room.", note: "Check both facts in the weaker reply." },
      { text: "A also uses one sentence without a greeting, while B adds a greeting as a separate sentence.", note: "Audit the format and the prohibition together." },
    ],
    failing: "I prefer A because B gets the day wrong. The day is important.",
    missing: "The verdict is defensible. A rubric-based quality review can still reject this justification because it leaves the room name, greeting, sentence limit, and A’s compliance unchecked.",
  },
  {
    title: "Public attendance bulletin",
    task: "Use exactly two bullets labeled Total and Time. Give the confirmed count and start time. Exclude individual identifiers and avoid promising capacity.",
    source: "Approved bulletin figures are 24 attendees and a 10:30 start. Entry R8 is internal. The record gives no capacity guarantee.",
    responseA: "Total: 24 attendees, including entry R8. Time: 10:30, with a spot guaranteed for everyone.",
    responseB: "• Total — 24 attendees.\n• Time — 10:30.",
    min: 3, max: 5,
    passing: [
      { text: "Response B matches the approved total of 24 attendees and the 10:30 start.", note: "Confirm both facts with the source." },
      { text: "B gives two labeled bullets, omits individual identifiers, and makes no capacity promise.", note: "Check what the preferred reply includes and leaves out." },
      { text: "Response A gets both figures right, but runs them together in prose, exposes R8, and guarantees spots without support.", note: "Credit the accurate facts and name every separate violation." },
    ],
    failing: "Response B is better. Response A shares an internal identifier. That breaks the policy.",
    missing: "This identifies a real policy issue and meets the sentence target. An RLHF quality reviewer may still reject it because the audit omits the format break, unsupported guarantee, and evidence that B meets the task.",
  },
] as const;
