/* Payload estático carregado de forma síncrona via importScripts no Worker */
(function () {
  var acc = 0;
  for (var i = 0; i < 25000; ++i) {
    acc += (i * 7) % 13;
  }
  self.__ps4TestPayloadAccumulator = (self.__ps4TestPayloadAccumulator || 0) + acc;
  self.__ps4TestPayloadLoaded = (self.__ps4TestPayloadLoaded || 0) + 1;
})();