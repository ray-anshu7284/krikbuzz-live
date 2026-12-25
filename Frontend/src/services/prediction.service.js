import api from "./api.js";

async function submitPrediction({
  matchId,
  inningsNumber,
  overNumber,
  predictedBucket,
}) {
  const response = await api.post("/predictions", {
    matchId,
    inningsNumber,
    overNumber,
    predictedBucket,
  });
  return response.data;
}

async function fetchMyPredictions() {
  const response = await api.get("/predictions/my");
  return response.data.predictions || [];
}

async function fetchOverPredictions(matchId, inningsNumber, overNumber) {
  const response = await api.get(
    `/predictions/${matchId}/${inningsNumber}/${overNumber}`
  );
  return response.data.predictions || [];
}

export { submitPrediction, fetchMyPredictions, fetchOverPredictions };
