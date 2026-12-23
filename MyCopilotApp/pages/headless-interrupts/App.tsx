// ADDED: this page gives no App.tsx; it mounts HeadlessInterruptPanel under the provider, set up as in
// "Pausing the Agent for Input" (Provider setup).
import { View } from "react-native";
import { CopilotKitProvider } from "@copilotkit/react-native/headless";
import { HeadlessInterruptPanel } from "./src/HeadlessInterruptPanel";

const runtimeUrl = "http://10.0.2.2:8372/headless-interrupts/api/copilotkit"; // CHANGED: harness runtime for this page (emulator host 10.0.2.2)

export default function App() {
  return (
    <CopilotKitProvider runtimeUrl={runtimeUrl}>
      <View style={{ flex: 1, padding: 24, paddingTop: 48 }}>
        <HeadlessInterruptPanel />
      </View>
    </CopilotKitProvider>
  );
}
