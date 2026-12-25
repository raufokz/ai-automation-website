"use client";

import { PageHeader } from "@/components/dashboard/page-header";
import { ImageStudio } from "@/components/studio/image-studio";
import { Recorder } from "@/components/studio/recorder";
import { TranscribeStudio } from "@/components/studio/transcribe-studio";
import { VoiceStudio } from "@/components/studio/voice-studio";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function StudioView({ demo }: { demo: boolean }) {
  return (
    <div>
      <PageHeader title="Studio" description="Make images and voice-overs, turn speech into text and record your screen, using free tools." />
      <Tabs defaultValue="recorder" className="space-y-4">
        <TabsList>
          <TabsTrigger value="recorder">Screen recorder</TabsTrigger>
          <TabsTrigger value="image">Images</TabsTrigger>
          <TabsTrigger value="voice">Voice</TabsTrigger>
          <TabsTrigger value="text">Speech to text</TabsTrigger>
        </TabsList>
        <TabsContent value="recorder" className="mt-0">
          <Recorder demo={demo} />
        </TabsContent>
        <TabsContent value="image" className="mt-0">
          <ImageStudio demo={demo} />
        </TabsContent>
        <TabsContent value="voice" className="mt-0">
          <VoiceStudio />
        </TabsContent>
        <TabsContent value="text" className="mt-0">
          <TranscribeStudio demo={demo} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
