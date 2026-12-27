/**
 * Validation utilities for multipart questions.
 * Ensures data integrity by catching duplicate/missing parts before save.
 */

export interface PartValidationError {
  type: 'duplicate' | 'gap' | 'invalid_number' | 'missing_id';
  message: string;
  partNumbers?: number[];
}

export interface QuestionPartForValidation {
  id?: string;
  partNumber: number;
  questionText: string;
  modelAnswer: string;
}

/**
 * Validates that parts have unique, consecutive part numbers starting from 1.
 * Returns an array of errors (empty if valid).
 */
export function validateParts(parts: QuestionPartForValidation[]): PartValidationError[] {
  const errors: PartValidationError[] = [];
  
  if (parts.length === 0) {
    errors.push({
      type: 'gap',
      message: 'At least one part is required',
    });
    return errors;
  }

  // Check for invalid part numbers (must be positive integers)
  const invalidNumbers = parts.filter(p => !Number.isInteger(p.partNumber) || p.partNumber < 1);
  if (invalidNumbers.length > 0) {
    errors.push({
      type: 'invalid_number',
      message: `Invalid part number(s): ${invalidNumbers.map(p => p.partNumber).join(', ')}. Part numbers must be positive integers.`,
      partNumbers: invalidNumbers.map(p => p.partNumber),
    });
  }

  // Check for duplicate part numbers
  const partNumberCounts = new Map<number, number>();
  for (const part of parts) {
    partNumberCounts.set(part.partNumber, (partNumberCounts.get(part.partNumber) || 0) + 1);
  }
  
  const duplicates = Array.from(partNumberCounts.entries())
    .filter(([_, count]) => count > 1)
    .map(([num, _]) => num);
  
  if (duplicates.length > 0) {
    errors.push({
      type: 'duplicate',
      message: `Duplicate part number(s): ${duplicates.join(', ')}. Each part must have a unique number.`,
      partNumbers: duplicates,
    });
  }

  // Check for gaps in sequence (parts should be 1, 2, 3, ... N)
  const sortedNumbers = parts.map(p => p.partNumber).sort((a, b) => a - b);
  const expectedSequence = Array.from({ length: parts.length }, (_, i) => i + 1);
  
  if (JSON.stringify(sortedNumbers) !== JSON.stringify(expectedSequence)) {
    const missing = expectedSequence.filter(n => !sortedNumbers.includes(n));
    const extra = sortedNumbers.filter(n => !expectedSequence.includes(n));
    
    let message = 'Part numbers must be consecutive starting from 1.';
    if (missing.length > 0) {
      message += ` Missing: ${missing.join(', ')}.`;
    }
    if (extra.length > 0) {
      message += ` Unexpected: ${extra.join(', ')}.`;
    }
    
    errors.push({
      type: 'gap',
      message,
      partNumbers: [...missing, ...extra],
    });
  }

  return errors;
}

/**
 * Checks if existing parts are missing their database IDs.
 * This can happen if state was corrupted - we should block save and prompt reload.
 */
export function validateExistingPartsHaveIds(
  parts: QuestionPartForValidation[],
  existingDbPartNumbers: Set<number>
): PartValidationError[] {
  const errors: PartValidationError[] = [];
  
  const missingIds = parts.filter(p => 
    existingDbPartNumbers.has(p.partNumber) && !p.id
  );
  
  if (missingIds.length > 0) {
    errors.push({
      type: 'missing_id',
      message: `Part(s) ${missingIds.map(p => p.partNumber).join(', ')} exist in the database but are missing their ID. Please reload the question to fix this.`,
      partNumbers: missingIds.map(p => p.partNumber),
    });
  }
  
  return errors;
}

/**
 * Renumbers parts to be consecutive starting from 1.
 * Preserves the order of parts but fixes the numbering.
 */
export function renumberParts<T extends { partNumber: number }>(parts: T[]): T[] {
  return parts.map((part, index) => ({
    ...part,
    partNumber: index + 1,
  }));
}

/**
 * Formats validation errors into a user-friendly message.
 */
export function formatValidationErrors(errors: PartValidationError[]): string {
  return errors.map(e => e.message).join(' ');
}
