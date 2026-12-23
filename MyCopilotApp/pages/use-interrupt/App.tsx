import { CopilotKitProvider } from "@copilotkit/react-native/headless";
import { MeetingChat } from "./src/MeetingChat";

const runtimeUrl = "http://10.0.2.2:8372/use-interrupt/api/copilotkit"; // CHANGED: emulator host 10.0.2.2 and harness page runtime (doc: localhost:8200; "See the quickstart for emulator and device hosts")

export default function App() {
  return (
    <CopilotKitProvider runtimeUrl={runtimeUrl}>
      <MeetingChat />
    </CopilotKitProvider>
  );
}
