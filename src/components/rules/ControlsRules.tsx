import { useTranslation } from 'react-i18next'

export default function ControlsRules() {
  const { t } = useTranslation()
  const rows: [string, string][] = [
    [t('rules.controls.pan'), t('rules.controls.panHow')],
    [t('rules.controls.select'), t('rules.controls.selectHow')],
    [t('rules.controls.selectSeveral'), t('rules.controls.selectSeveralHow')],
    [t('rules.controls.move'), t('rules.controls.moveHow')],
    [t('rules.controls.planet'), t('rules.controls.planetHow')],
    [t('rules.controls.pause'), t('rules.controls.pauseHow')],
    [t('rules.controls.speed'), t('rules.controls.speedHow')],
    [t('rules.controls.research'), t('rules.controls.researchHow')],
    [t('rules.controls.close'), t('rules.controls.closeHow')],
    [t('rules.controls.events'), t('rules.controls.eventsHow')],
    [t('rules.controls.fleets'), t('rules.controls.fleetsHow')],
  ]
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-xs text-slate-500">
        <tr>
          <th className="py-1 pr-3 font-medium">{t('rules.controls.action')}</th>
          <th className="py-1 font-medium">{t('rules.controls.how')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([action, how]) => (
          <tr key={action} className="border-t border-slate-800 align-top">
            <td className="py-1.5 pr-3 text-slate-200">{action}</td>
            <td className="py-1.5 text-slate-400">{how}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
