const BUCKET_OPTIONS = [
  { value: "0-5", label: "0–5 runs", description: "Low scoring over" },
  { value: "6-10", label: "6–10 runs", description: "Medium scoring over" },
  { value: "11+", label: "11+ runs", description: "High scoring over" },
];

function PredictionCard({
  inningsNumber,
  overNumber,
  selectedBucket,
  onSelectBucket,
  onSubmit,
  existingPrediction,
  isLocked,
  submitting,
  error,
  successMessage,
}) {
  const disabled = Boolean(existingPrediction) || isLocked || submitting;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-white">
            Predict Innings {inningsNumber}, Over {overNumber}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Exact match: 10 pts • Adjacent bucket: 3 pts • Otherwise: 0 pts
          </p>
        </div>

        {isLocked ? (
          <span className="rounded-full bg-red-500/15 px-3 py-1 text-xs font-semibold text-red-400">
            Locked
          </span>
        ) : existingPrediction ? (
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-400">
            Submitted
          </span>
        ) : (
          <span className="rounded-full bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-400">
            Open
          </span>
        )}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {BUCKET_OPTIONS.map((option) => {
          const isSelected =
            (existingPrediction &&
              existingPrediction.predictedBucket === option.value) ||
            (!existingPrediction && selectedBucket === option.value);

          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              onClick={() => onSelectBucket(option.value)}
              className={`rounded-xl border p-4 text-left transition ${
                isSelected
                  ? "border-emerald-400 bg-emerald-500/15 text-white"
                  : "border-slate-700 bg-slate-950 text-slate-200 hover:border-slate-500"
              } ${disabled ? "cursor-not-allowed opacity-75" : ""}`}
            >
              <p className="text-lg font-bold">{option.label}</p>
              <p className="mt-1 text-xs text-slate-400">{option.description}</p>
            </button>
          );
        })}
      </div>

      {existingPrediction && (
        <div className="mt-4 rounded-xl bg-slate-950 p-3.5 text-sm text-slate-200">
          Your prediction:{" "}
          <span className="font-semibold text-emerald-400">
            {existingPrediction.predictedBucket} runs
          </span>
          {existingPrediction.isEvaluated ? (
            <span className="ml-3 text-slate-300">
              • Actual: {existingPrediction.actualRuns} runs • Earned:{" "}
              <span className="font-bold text-emerald-400">
                {existingPrediction.points} pts
              </span>
            </span>
          ) : (
            <span className="ml-3 text-slate-400">
              • Waiting for over completion
            </span>
          )}
        </div>
      )}

      {isLocked && !existingPrediction && (
        <p className="mt-4 text-sm text-amber-300">
          Predictions for this over are closed because the over has started.
        </p>
      )}

      {error && (
        <p className="mt-4 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </p>
      )}

      {successMessage && (
        <p className="mt-4 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-400">
          {successMessage}
        </p>
      )}

      {!existingPrediction && (
        <button
          type="button"
          onClick={onSubmit}
          disabled={disabled || !selectedBucket}
          className="mt-5 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Submitting..." : "Submit Prediction"}
        </button>
      )}
    </div>
  );
}

export default PredictionCard;
