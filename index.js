import 'expo-router/entry';
import { AppRegistry } from 'react-native';

//keep overlay off startup path
AppRegistry.registerComponent('AssistantOverlay', () => require('./src/components/features/AssistantOverlay').default);
AppRegistry.registerComponent('OperaDream', () => require('./src/components/features/OperaDream').default);
