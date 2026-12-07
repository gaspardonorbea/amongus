import { ParticipantList } from "../components/ParticipantList";

export function CrewPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="display mb-10 text-5xl text-ink sm:text-6xl">De crew</h1>
      <ParticipantList />
    </div>
  );
}
