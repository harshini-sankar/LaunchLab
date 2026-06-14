import { Rocket } from "lucide-react";

export const Home = () => {
  return (
    <div className="flex items-center justify-center min-h-screen bg-obsidian">
      <div className="flex flex-col items-center space-y-4">
        <Rocket className="w-12 h-12 text-text-secondary/30" strokeWidth={1} />
        <p className="text-text-secondary">Nothing here yet</p>
      </div>
    </div>
  );
};
