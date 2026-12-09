import { useId, useMemo, useState } from "react";
import QRCode from "qrcode";
import { avatarSources } from "../lib/avatarUtils";
import { cardFields, cardLayout } from "../lib/studentIdCardLayout";
import { initials } from "../lib/utils";

const assets = (import.meta.env?.BASE_URL ?? "/") + "images/branding/";
const { width, height, ink, navy, location, logo, instituteName, photo, qr } =
  cardLayout;

function CardQrCode({ url }) {
  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
    const commands = [];
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++)
        if (modules.get(row, col))
          commands.push(`M${col + 4} ${row + 4}h1v1h-1z`);
    }
    return { size: modules.size + 8, path: commands.join("") };
  }, [url]);
  return (
    <svg
      x={qr.x}
      y={qr.y}
      width={qr.size}
      height={qr.size}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      aria-label="QR code for authorized staff to open the student record"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

function Portrait({ sources, name, onStatus }) {
  const clip = useId();
  const [index, setIndex] = useState(0);
  const url = sources[index];
  return (
    <g className="student-id-photo">
      <defs>
        <clipPath id={clip}>
          <rect
            x={photo.x + 2}
            y={photo.y + 2}
            width={photo.width - 4}
            height={photo.height - 4}
            rx={photo.radius - 2}
          />
        </clipPath>
      </defs>
      {url ? (
        <image
          key={url}
          href={url}
          x={photo.x + 2}
          y={photo.y + 2}
          width={photo.width - 4}
          height={photo.height - 4}
          clipPath={`url(#${clip})`}
          preserveAspectRatio="xMidYMid slice"
          aria-label={`Profile avatar for ${name}`}
          onLoad={() => onStatus("ready")}
          onError={() => {
            setIndex(index + 1);
            if (index + 1 === sources.length) onStatus("unavailable");
          }}
        />
      ) : (
        <text
          x={photo.x + photo.width / 2}
          y={photo.y + photo.height / 2 + 12}
          textAnchor="middle"
          fill={navy}
          fontSize="43"
        >
          {initials(name)}
        </text>
      )}
    </g>
  );
}

export default function StudentIdArtwork({
  card,
  person,
  svgRef,
  onImageStatus,
}) {
  const title = useId();
  const description = useId();
  const sources = avatarSources(person);
  const fields = cardFields(card);
  return (
    <article className="student-id-card" aria-label="Student ID card">
      <svg
        ref={svgRef}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={`${title} ${description}`}
        fontFamily="Arial, 'Nirmala UI', sans-serif"
        fontWeight="700"
        fill={navy}
      >
        <title id={title}>Student ID card for {card.student}</title>
        <desc id={description}>
          Ziyora Educational Institute.{" "}
          {fields
            .map(({ label, fullValue }) => `${label}: ${fullValue}`)
            .join(". ")}
          . The QR code opens the protected staff record.
        </desc>
        <image
          href={assets + "student-id-frame.svg"}
          width={width}
          height={height}
          onLoad={() => onImageStatus("frame", "ready")}
          onError={() => onImageStatus("frame", "error")}
        />
        <image
          href={assets + "ziyora-icon.png"}
          {...logo}
          aria-hidden="true"
          onLoad={() => onImageStatus("logo", "ready")}
          onError={() => onImageStatus("logo", "error")}
        />
        {instituteName.map(({ label, x, baseline, fontSize }) => (
          <text key={label} x={x} y={baseline} fontSize={fontSize}>
            {label}
          </text>
        ))}
        <text x="487" y="51" fontSize="17">
          {location.map((label, index) => (
            <tspan key={label} x="487" dy={index ? 22 : 0}>
              {label}
            </tspan>
          ))}
        </text>
        <text x="428" y="168" fill="#fff" textAnchor="middle" fontSize="34">
          STUDENT ID CARD
        </text>
        <Portrait
          key={JSON.stringify(sources)}
          sources={sources}
          name={card.student}
          onStatus={(status) => onImageStatus("photo", status)}
        />
        {fields.map((field) => (
          <g key={field.label}>
            <text x={field.x} y={field.y + 20} fontSize="17">
              {field.label}
            </text>
            <text
              x={field.x}
              y={field.y + field.valueBaseline}
              fontSize={field.valueSize}
              fill={ink}
            >
              {field.lines.map((line, index) => (
                <tspan
                  key={index}
                  x={field.x}
                  dy={index ? field.lineHeight : 0}
                >
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        ))}
        <CardQrCode url={card.scanUrl} />
      </svg>
    </article>
  );
}
