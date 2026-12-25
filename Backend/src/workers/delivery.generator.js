// Predefined demo deliveries covering all basic cricket events:
// dot ball, single, double, four, six, wide, no-ball, and wicket.
// 12 legal balls (2 full overs) + 1 wide + 1 no-ball = 14 deliveries per cycle.
const DELIVERY_SEQUENCE = [
  { batRuns: 0, extras: 0, extraType: null, totalRuns: 0, legal: true, wicket: false, wicketType: null },
  { batRuns: 1, extras: 0, extraType: null, totalRuns: 1, legal: true, wicket: false, wicketType: null },
  { batRuns: 4, extras: 0, extraType: null, totalRuns: 4, legal: true, wicket: false, wicketType: null },
  { batRuns: 0, extras: 1, extraType: "wide", totalRuns: 1, legal: false, wicket: false, wicketType: null },
  { batRuns: 2, extras: 0, extraType: null, totalRuns: 2, legal: true, wicket: false, wicketType: null },
  { batRuns: 0, extras: 0, extraType: null, totalRuns: 0, legal: true, wicket: true, wicketType: "bowled" },
  { batRuns: 0, extras: 0, extraType: null, totalRuns: 0, legal: true, wicket: false, wicketType: null },
  { batRuns: 1, extras: 0, extraType: null, totalRuns: 1, legal: true, wicket: false, wicketType: null },
  { batRuns: 0, extras: 1, extraType: "no-ball", totalRuns: 1, legal: false, wicket: false, wicketType: null },
  { batRuns: 6, extras: 0, extraType: null, totalRuns: 6, legal: true, wicket: false, wicketType: null },
  { batRuns: 2, extras: 0, extraType: null, totalRuns: 2, legal: true, wicket: false, wicketType: null },
  { batRuns: 4, extras: 0, extraType: null, totalRuns: 4, legal: true, wicket: false, wicketType: null },
  { batRuns: 0, extras: 0, extraType: null, totalRuns: 0, legal: true, wicket: false, wicketType: null },
  { batRuns: 1, extras: 0, extraType: null, totalRuns: 1, legal: true, wicket: false, wicketType: null },
];

// Return one delivery template at a time based on the current step index.
// When stepIndex reaches the end, % wraps it back to the beginning.
function getNextDelivery(stepIndex) {
  const index = stepIndex % DELIVERY_SEQUENCE.length;
  const template = DELIVERY_SEQUENCE[index];

  // Return a fresh copy so other code cannot accidentally modify the original list.
  return {
    batRuns: template.batRuns,
    extras: template.extras,
    extraType: template.extraType,
    totalRuns: template.totalRuns,
    legal: template.legal,
    wicket: template.wicket,
    wicketType: template.wicketType,
  };
}

export { DELIVERY_SEQUENCE, getNextDelivery };
