import { Star } from "lucide-react";

interface StarRatingProps {
  rating: number;
  onRatingChange?: (rating: number) => void;
  label?: string;
  readonly?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const StarRating = ({ rating, onRatingChange, label, readonly = false, size = 'md' }: StarRatingProps) => {
  const sizeClasses = {
    sm: 'h-4 w-4',
    md: 'h-8 w-8',
    lg: 'h-10 w-10'
  };

  const starSize = sizeClasses[size];

  return (
    <div className={label ? "space-y-2" : ""}>
      {label && <label className="text-sm font-medium">{label}</label>}
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          readonly ? (
            <Star
              key={star}
              className={`${starSize} ${
                star <= rating
                  ? "fill-primary text-primary"
                  : "fill-muted text-muted-foreground"
              }`}
            />
          ) : (
            <button
              key={star}
              type="button"
              onClick={() => onRatingChange?.(star)}
              className="transition-colors hover:scale-110 transform"
            >
              <Star
                className={`${starSize} ${
                  star <= rating
                    ? "fill-primary text-primary"
                    : "fill-muted text-muted-foreground"
                }`}
              />
            </button>
          )
        ))}
      </div>
    </div>
  );
};
