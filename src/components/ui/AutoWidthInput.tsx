import { useState } from "react";
import {
    Platform,
    StyleProp,
    Text,
    TextInput,
    TextInputProps,
    TextStyle,
    View,
} from "react-native";

type AutoWidthInputProps = Omit<TextInputProps, "style"> & {
  style: StyleProp<TextStyle>;
  //width of the text shown before editing, avoids a jump on open
  initialWidth?: number;
};

const MIN_WIDTH = 40;
//room for the caret
const CARET_SPACE = 4;

const toWidth = (w = 0) => Math.max(MIN_WIDTH, Math.ceil(w) + CARET_SPACE);

//text input whose width follows its content
export default function AutoWidthInput({
  style,
  value = "",
  placeholder,
  initialWidth,
  ...rest
}: AutoWidthInputProps) {
  const [width, setWidth] = useState(() => toWidth(initialWidth));

  return (
    <View style={{ flexDirection: "row", maxWidth: "100%" }}>
      {/* hidden twin gives the text width */}
      <Text
        style={[
          style,
          { position: "absolute", opacity: 0 },
          Platform.OS === "web" && ({ maxWidth: "none" } as any),
        ]}
        numberOfLines={1}
        onLayout={(e) => setWidth(toWidth(e.nativeEvent.layout.width))}
        pointerEvents="none"
      >
        {value || placeholder || " "}
      </Text>
      <TextInput
        style={[style, { width, maxWidth: "100%" }]}
        value={value}
        placeholder={placeholder}
        {...rest}
      />
    </View>
  );
}
