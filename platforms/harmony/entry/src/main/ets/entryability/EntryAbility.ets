import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';

const TAG: string = 'FushengYiji';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    hilog.info(0x0000, TAG, 'onCreate');
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        hilog.error(0x0000, TAG, 'loadContent failed: %{public}s', JSON.stringify(err));
        return;
      }
      // 与 Android 版一致：纸色状态栏，浅色文字图标
      const win = windowStage.getMainWindowSync();
      win.setWindowSystemBarProperties({
        statusBarColor: '#F5F1E7',
        statusBarContentColor: '#211D19',
        navigationBarColor: '#F5F1E7',
        navigationBarContentColor: '#211D19'
      });
    });
  }
}
