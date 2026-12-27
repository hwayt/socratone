import { LatexRenderer } from "@/components/LatexRenderer";
import { useSignedUrls } from "@/hooks/useSignedUrl";

interface ContentRendererProps {
  text: string;
  format: 'plain' | 'latex';
  images?: string[];
  className?: string;
}

export const ContentRenderer = ({ 
  text, 
  format, 
  images = [], 
  className = "" 
}: ContentRendererProps) => {
  // Get signed URLs for secure image display
  const { signedUrls } = useSignedUrls(images);
  
  return (
    <div className={`space-y-4 ${className}`}>
      {/* Text content */}
      {text && (
        format === 'latex' ? (
          <LatexRenderer content={text} />
        ) : (
          <div className="whitespace-pre-wrap">{text}</div>
        )
      )}

      {/* Images */}
      {images.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          {images.map((url, index) => (
            <div key={index} className="relative group">
              <img
                src={signedUrls[index] || url}
                alt={`Image ${index + 1}`}
                className="w-full rounded-lg border shadow-sm hover:shadow-md transition-shadow cursor-pointer"
                onClick={() => {
                  const displayUrl = signedUrls[index] || url;
                  window.open(displayUrl, '_blank');
                }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
