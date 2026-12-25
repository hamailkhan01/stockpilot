import type { Metadata } from "next";
import { Footer, Nav } from "@/components/ui";
import { Workspace } from "@/components/workspace/Workspace";

export const metadata: Metadata = { title: "Plan stock | StockPilot" };

export default function AppPage() {
  return (
    <>
      <Nav />
      <main className="min-h-[70vh]">
        <Workspace />
      </main>
      <Footer />
    </>
  );
}
