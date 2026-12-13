import { App, message as staticMessage } from 'antd'
import type { MessageInstance } from 'antd/es/message/interface'

export function useAntdMessage(): MessageInstance {
  const { message } = App.useApp()
  return typeof message?.success === 'function' ? message : staticMessage
}
