import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, Sprout, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePredict, type LeafClassResult } from "@/hooks/use-api";

export default function DetectPage() {
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [previousFile, setPreviousFile] = useState<File | null>(null);
  const [currentPreview, setCurrentPreview] = useState<string | null>(null);
  const [previousPreview, setPreviousPreview] = useState<string | null>(null);
  const { predict, result, isLoading, error, reset } = usePredict();

  useEffect(() => {
    if (!currentFile) { setCurrentPreview(null); return; }
    const url = URL.createObjectURL(currentFile);
    setCurrentPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [currentFile]);
  useEffect(() => {
    if (!previousFile) { setPreviousPreview(null); return; }
    const url = URL.createObjectURL(previousFile);
    setPreviousPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [previousFile]);

  const choose = (setter: (file: File | null) => void, file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setter(null); reset(); return; }
    setter(file);
    reset();
  };
  const runDetection = async () => {
    if (!currentFile || isLoading) return;
    try { await predict(currentFile, previousFile); } catch { /* Hook displays the backend error. */ }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-6 py-10">
      <motion.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="mb-2 flex items-center gap-2 text-3xl font-display font-bold"><Sprout className="h-8 w-8 text-primary" />Leaf disease detection</h1>
        <p className="max-w-2xl text-muted-foreground">Use a current photo, and optionally compare it with a previous photo. The local model identifies crop and disease from its class labels.</p>
      </motion.header>

      <section className="grid gap-4 md:grid-cols-2">
        <PhotoPicker title="Current leaf photo (required)" file={currentFile} preview={currentPreview} onChange={(file) => choose(setCurrentFile, file)} />
        <PhotoPicker title="Previous leaf photo (optional)" file={previousFile} preview={previousPreview} onChange={(file) => choose(setPreviousFile, file)} />
      </section>
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={runDetection} disabled={!currentFile || isLoading}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{isLoading ? "Checking photos…" : "Detect disease"}
        </Button>
        {(currentFile || previousFile) && <Button type="button" variant="ghost" onClick={() => { setCurrentFile(null); setPreviousFile(null); reset(); }} disabled={isLoading}>Clear photos</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <AnimatePresence>
        {result && (
          <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5" aria-live="polite">
            <div className="grid gap-4 md:grid-cols-2">
              <ResultCard title="Current photo" result={result.current} />
              {result.previous ? <ResultCard title="Previous photo" result={result.previous} /> : <div className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">No previous photo was supplied.</div>}
            </div>
            {result.previous && <section className="glass-card-elevated rounded-2xl border border-border/60 p-5"><h2 className="font-display text-lg font-semibold">What changed</h2><ul className="mt-2 list-inside list-disc space-y-1 text-sm text-muted-foreground">{result.changes.map((change) => <li key={change}>{change}</li>)}</ul></section>}
            <p className="text-xs text-muted-foreground">The model reports class predictions and confidence only. It does not estimate severity.</p>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

function PhotoPicker({ title, file, preview, onChange }: { title: string; file: File | null; preview: string | null; onChange: (file?: File) => void }) {
  return <label className="glass-card block min-h-56 cursor-pointer rounded-2xl border border-border/60 p-5">
    <span className="mb-3 block font-medium">{title}</span>
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border/80 p-4 text-center hover:bg-muted/30">
      {preview ? <img src={preview} alt={`${title} preview`} className="max-h-64 w-full rounded-lg object-contain" /> : <Upload className="h-9 w-9 text-muted-foreground" />}
      <span className="text-sm text-muted-foreground">{file?.name ?? "Choose or take a leaf photo"}</span>
    </div>
    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(event) => onChange(event.currentTarget.files?.[0])} />
  </label>;
}

function ResultCard({ title, result }: { title: string; result: LeafClassResult }) {
  return <div className="glass-card-elevated rounded-2xl border border-border/60 p-6">
    <div className="flex items-center gap-3"><CheckCircle2 className="h-7 w-7 text-primary" /><div><p className="text-xs uppercase tracking-wide text-muted-foreground">{title}</p><h2 className="text-2xl font-display font-bold">{result.crop}</h2></div></div>
    <dl className="mt-5 grid gap-4 sm:grid-cols-2"><div><dt className="text-sm text-muted-foreground">Disease</dt><dd className="text-lg font-semibold">{result.disease}</dd></div><div><dt className="text-sm text-muted-foreground">Confidence</dt><dd className="text-lg font-semibold">{(result.confidence * 100).toFixed(1)}%</dd></div></dl>
    {result.not_sure && <p className="mt-4 rounded-md bg-muted px-3 py-2 text-sm font-medium">Not sure — model confidence is below 70%.</p>}
  </div>;
}
