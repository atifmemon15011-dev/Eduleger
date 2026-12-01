import { useState } from "react";
import Button from "./ui/Button.jsx";
import Card from "./ui/Card.jsx";
import StatusBanner from "./ui/StatusBanner.jsx";
import { api } from "../lib/api.js";

export default function AwardListUploadCard({ onUploaded }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  async function handleUpload(e) {
    e.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    setResult(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await api("/grades/award-list", { method: "POST", body });
      setResult(res);
      setFile(null);
      if (onUploaded) onUploaded();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card
      title="Upload award list (.csv)"
      description="Publish initial student marks (columns: student_id, student_name, course_code, course_name, marks). Once published, existing marks are locked and can only be changed via the 2-of-3 Multi-Sig Audit Trail."
    >
      <form onSubmit={handleUpload} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="file"
          accept=".csv"
          disabled={uploading}
          onChange={(e) => {
            setFile(e.target.files?.[0] || null);
            setError(null);
            setResult(null);
          }}
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:outline-2 focus:outline-primary"
        />
        <Button type="submit" loading={uploading} disabled={!file}>
          Upload Award List
        </Button>
      </form>
      {error ? (
        <div className="mt-3">
          <StatusBanner tone="error" title="Upload failed">{error}</StatusBanner>
        </div>
      ) : null}
      {result ? (
        <div className="mt-3 space-y-2">
          <StatusBanner tone="success" title="Award list processed">
            Published & locked: {result.created} · Skipped (already locked): {result.skipped_locked}
          </StatusBanner>
          {result.errors?.length ? (
            <StatusBanner tone="warning" title="Row warnings">
              <ul className="list-disc pl-4 text-xs">
                {result.errors.map((msg, i) => <li key={i}>{msg}</li>)}
              </ul>
            </StatusBanner>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
