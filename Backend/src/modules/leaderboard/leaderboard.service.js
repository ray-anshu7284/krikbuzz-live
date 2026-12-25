import Prediction from "../prediction/prediction.model.js";
import { getMatchById } from "../match/match.service.js";

// Build the leaderboard for a match using only evaluated predictions.
// Users with equal totalPoints share the same rank (e.g., 1, 2, 2, 4).
async function getMatchLeaderboard(matchId) {
  await getMatchById(matchId);

  const grouped = await Prediction.aggregate([
    {
      $match: {
        matchId,
        isEvaluated: true,
      },
    },
    {
      $group: {
        _id: "$userId",
        totalPoints: { $sum: "$points" },
        // Only exact matches earn 10 points; adjacent (3 points) do not count.
        correctPredictions: {
          $sum: {
            $cond: [{ $eq: ["$points", 10] }, 1, 0],
          },
        },
      },
    },
    {
      $lookup: {
        from: "users",
        localField: "_id",
        foreignField: "_id",
        as: "user",
      },
    },
    {
      $unwind: {
        path: "$user",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $sort: {
        totalPoints: -1,
        correctPredictions: -1,
        "user.name": 1,
      },
    },
  ]);

  const leaderboard = [];
  let currentRank = 0;

  for (let i = 0; i < grouped.length; i++) {
    const row = grouped[i];

    // If points match the previous user's points, keep the same rank.
    if (i === 0) {
      currentRank = 1;
    } else if (row.totalPoints < grouped[i - 1].totalPoints) {
      currentRank = i + 1;
    }

    leaderboard.push({
      rank: currentRank,
      userId: row._id.toString(),
      userName: row.user ? row.user.name : "Unknown User",
      totalPoints: row.totalPoints,
      correctPredictions: row.correctPredictions,
    });
  }

  return leaderboard;
}

// Get one user's rank and stats inside a match leaderboard.
async function getUserLeaderboardEntry(matchId, userId, userName) {
  const leaderboard = await getMatchLeaderboard(matchId);

  for (let i = 0; i < leaderboard.length; i++) {
    if (leaderboard[i].userId === userId) {
      return {
        rank: leaderboard[i].rank,
        userName: leaderboard[i].userName,
        totalPoints: leaderboard[i].totalPoints,
        correctPredictions: leaderboard[i].correctPredictions,
      };
    }
  }

  return {
    rank: null,
    userName,
    totalPoints: 0,
    correctPredictions: 0,
  };
}

export { getMatchLeaderboard, getUserLeaderboardEntry };
