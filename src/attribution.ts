export interface Speaker {
  id: string;
  name: string;
  color: string;
  avatar: string;
  canTranscribe: boolean;
  transcribeMe: boolean;
  micOn: boolean;
}

export function speakerFor(people: Speaker[], from: string, speakerId: string, on: boolean): Speaker | undefined {
  if (!on) return;
  const speaker = people.find((person) => person.id === speakerId);
  if (!speaker?.transcribeMe || !speaker.micOn) return;
  if (from === speakerId) return speaker;
  const helper = people
    .filter((person) => person.canTranscribe)
    .map((person) => person.id)
    .sort()[0];
  return !speaker.canTranscribe && helper === from ? speaker : undefined;
}
