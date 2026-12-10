import { Button, Card } from "./ui";
import { Feedback } from "./Records";
import useDocument from "../hooks/useDocument";

export function DocumentPreview({ preview, onClose }) {
  if (!preview) return null;
  return (
    <Card
      title={preview.title ? `${preview.title} preview` : "PDF preview"}
      className="document-preview"
    >
      <div className="form-actions">
        <a
          className="button button-primary"
          href={preview.url}
          download={preview.filename}
        >
          Download PDF
        </a>
        <a
          className="button button-outline"
          href={preview.url}
          target="_blank"
          rel="noopener"
        >
          Open PDF to print
        </a>
        <Button variant="outline" onClick={onClose}>
          Close preview
        </Button>
      </div>
      <p className="document-help">
        Choose {preview.printSize} paper and Actual size in the PDF viewer when
        printing.
      </p>
      <iframe
        className="document-frame"
        title={preview.title || "PDF preview"}
        src={preview.url}
      />
    </Card>
  );
}

export function DocumentActions({ type, filters, title }) {
  const { action, open, preview, clear } = useDocument();
  return (
    <>
      <Button
        icon="file"
        loading={action.busy}
        onClick={() => open(type, filters, title)}
      >
        Preview PDF
      </Button>
      <Feedback action={action} />
      <DocumentPreview preview={preview} onClose={clear} />
    </>
  );
}
