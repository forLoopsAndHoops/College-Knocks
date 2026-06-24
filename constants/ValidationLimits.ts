// Validation limits shared between client and server
export const VALIDATION_LIMITS = {
  title: 20,
  description: 150,
  publicLocation: 30,
  hostNotes: 100,
  rsvpDetails: 150,
  exactLocation: 30,
} as const;

// Helper function to get character count display text
export const getCharacterCountText = (currentLength: number, maxLength: number): string => {
  return `${currentLength}/${maxLength}`;
};

// Helper function to get character count color based on usage
export const getCharacterCountColor = (currentLength: number, maxLength: number): string => {
  const percentage = (currentLength / maxLength) * 100;
  if (percentage >= 90) return '#FF6B6B'; // Red when near limit
  if (percentage >= 75) return '#FFA500'; // Orange when getting close
  return '#888888'; // Gray when well under limit
};
