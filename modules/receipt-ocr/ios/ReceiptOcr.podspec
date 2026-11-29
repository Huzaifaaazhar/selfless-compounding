Pod::Spec.new do |s|
  s.name           = 'ReceiptOcr'
  s.version        = '0.1.0'
  s.summary        = 'On-device text recognition with line positions'
  s.description    = 'Uses Apple Vision (VNRecognizeTextRequest) to read receipts on the device.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
