import { useEffect } from 'react'
import { App as AntdApp, ConfigProvider } from 'antd'
import viVN from 'antd/locale/vi_VN'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'
import { AppRouter } from './app/router'
import { useAuth } from './features/auth/hooks/useAuth'

dayjs.locale('vi')

const notionCalmTheme = {
  token: {
    colorPrimary: '#0075de',
    colorInfo: '#0075de',
    colorSuccess: '#1aae39',
    colorWarning: '#dd5b00',
    colorError: '#c9372c',
    colorTextBase: '#191919',
    colorTextSecondary: '#615d59',
    colorBgLayout: '#f8fafc',
    colorBgContainer: '#ffffff',
    colorBorder: '#e5e3de',
    colorBorderSecondary: '#efede9',
    borderRadius: 6,
    borderRadiusLG: 10,
    borderRadiusSM: 4,
    fontFamily:
      "'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    fontSize: 14,
    wireframe: false,
  },
  components: {
    Button: {
      fontWeight: 500,
      controlHeight: 32,
      borderRadius: 6,
      primaryShadow: 'none',
      defaultShadow: 'none',
    },
    Card: {
      borderRadiusLG: 10,
      colorBorderSecondary: 'rgba(0, 0, 0, 0.08)',
    },
    Modal: {
      borderRadiusLG: 12,
    },
    Tag: {
      borderRadiusSM: 4,
    },
    Input: {
      borderRadius: 6,
      controlHeight: 32,
    },
    Select: {
      borderRadius: 6,
      controlHeight: 32,
    },
    Tabs: {
      inkBarColor: '#191919',
      itemSelectedColor: '#191919',
      itemColor: '#615d59',
    },
  },
}

function App() {
  const { checkAuth } = useAuth()

  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  return (
    <ConfigProvider theme={notionCalmTheme} locale={viVN}>
      <AntdApp>
        <AppRouter />
      </AntdApp>
    </ConfigProvider>
  )
}

export default App
