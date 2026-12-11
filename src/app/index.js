import { mount_ui } from '../ui/index.js';
import { create_app } from './state.js';

mount_ui(document.querySelector('#app'), create_app());
