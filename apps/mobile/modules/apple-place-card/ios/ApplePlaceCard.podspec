Pod::Spec.new do |s|
  s.name           = 'ApplePlaceCard'
  s.version        = '0.1.0'
  s.summary        = 'Apple Maps place search and place card for Vyago'
  s.description    = 'Searches Apple Maps points of interest and presents the Apple Maps place card.'
  s.license        = 'MIT'
  s.author         = 'Vyago'
  s.homepage       = 'https://vyago.app'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'MapKit'
  s.source_files   = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
