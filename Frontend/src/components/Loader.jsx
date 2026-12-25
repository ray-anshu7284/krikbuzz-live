function Loader({ message = "Loading..." }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10 text-slate-300">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400" />
      <span className="text-sm">{message}</span>
    </div>
  );
}

export default Loader;
