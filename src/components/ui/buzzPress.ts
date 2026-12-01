import { GestureResponderEvent } from "react-native";
import { vibrate } from "@/services/haptics";

//vibrate before the press handler, keeps a missing handler disabled
export const buzzPress = (handler?: (event: GestureResponderEvent) => void) =>
  handler && ((event: GestureResponderEvent) => {
    vibrate(10);
    handler(event);
  });
