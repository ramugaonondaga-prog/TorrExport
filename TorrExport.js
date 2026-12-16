(function () {
    'use strict';

    function startPlugin() {
        if (window.plugin_export_magnet_ready) return;
        window.plugin_export_magnet_ready = true;

        var interceptActive = false;
        var interceptTimeout = null;
        var tempHashes = [];

        function getTorrServerUrl() {
            var url = Lampa.Storage.field('torrserver_url');
            var use_two = Lampa.Storage.field('torrserver_use_link') === 'two';
            if (use_two && Lampa.Storage.field('torrserver_url_two')) {
                url = Lampa.Storage.field('torrserver_url_two');
            }
            if (!url) return '';
            if (url.indexOf('http') !== 0) url = 'http://' + url;
            return url.replace(/\/+$/, '');
        }

        function getAuthHeaders() {
            var headers = { 'Content-Type': 'application/json' };
            if (Lampa.Storage.field('torrserver_auth')) {
                var login = Lampa.Storage.field('torrserver_login') || '';
                var pass = Lampa.Storage.field('torrserver_password') || '';
                headers['Authorization'] = 'Basic ' + btoa(login + ':' + pass);
            }
            return headers;
        }

        function removeTorrentFromDB(hash) {
            if (!hash) return;
            var tsUrl = getTorrServerUrl();
            if (!tsUrl) return;

            $.ajax({
                url: tsUrl + '/torrents',
                type: 'POST',
                data: JSON.stringify({ action: 'rem', hash: hash }),
                headers: getAuthHeaders()
            });
        }

        function cleanupAllTempHashes() {
            while (tempHashes.length > 0) {
                var h = tempHashes.pop();
                removeTorrentFromDB(h);
            }
        }

        function fetchAndOpenM3U(hash, title) {
            var tsUrl = getTorrServerUrl();
            var playlistUrl = tsUrl + '/stream/playlist.m3u?link=' + hash + '&m3u&_t=' + Date.now();

            Lampa.Noty.show('Запуск в PotPlayer: ' + (title || hash));

            // Запускаем напрямую через протокол potplayer:// без флага /fullscreen от Lampa
            var link = document.createElement('a');
            link.href = 'potplayer://' + playlistUrl;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }

        if (window.Lampa && Lampa.Player && Lampa.Player.listener) {
            Lampa.Player.listener.follow('destroy', function () {
                cleanupAllTempHashes();
            });
        }

        var focusCleanupTimer = null;
        $(window).on('focus', function () {
            clearTimeout(focusCleanupTimer);
            focusCleanupTimer = setTimeout(function () {
                if (tempHashes.length > 0 && document.hasFocus()) {
                    cleanupAllTempHashes();
                }
            }, 2000);
        });

        if (window.Lampa && Lampa.Torserver && typeof Lampa.Torserver.add === 'function') {
            var origTorserverAdd = Lampa.Torserver.add;
            Lampa.Torserver.add = function (data, call, error) {
                if (interceptActive && data) {
                    interceptActive = false;
                    clearTimeout(interceptTimeout);

                    cleanupAllTempHashes();
                    data.save_to_db = false;

                    var wrappedCall = function (res) {
                        if (res && res.hash) {
                            tempHashes.push(res.hash);
                            fetchAndOpenM3U(res.hash, data.title);
                        } else {
                            Lampa.Noty.show('Ошибка: TorrServer не вернул hash');
                        }
                        if (typeof call === 'function') call.apply(this, arguments);
                    };

                    return origTorserverAdd.call(this, data, wrappedCall, error);
                }
                return origTorserverAdd.apply(this, arguments);
            };
        }

        setInterval(function () {
            var selectBox = $('.selectbox');
            if (!selectBox.length) return;

            var itemsContainer = selectBox.find('.selectbox__content, .scroll__body').first();
            if (!itemsContainer.length || itemsContainer.find('.custom-send-player-item').length) return;

            var addTorrentsItem = null;
            itemsContainer.find('.selectbox-item').each(function () {
                var txt = $(this).text();
                if (txt.indexOf('Мои торренты') !== -1 && txt.indexOf('Удалить') === -1) {
                    addTorrentsItem = $(this);
                }
            });

            if (!addTorrentsItem || !addTorrentsItem.length) return;

            var newItem = addTorrentsItem.clone();
            newItem.addClass('custom-send-player-item').removeClass('focus');
            newItem.find('.selectbox-item__title').text('Отправить ссылку на плеер');

            var sub = newItem.find('.selectbox-item__subtitle');
            if (sub.length) {
                sub.text('Плейлист в плеер');
            } else {
                newItem.append('<div class="selectbox-item__subtitle">Плейлист в плеер</div>');
            }

            newItem.on('hover:enter click', function (e) {
                e.preventDefault();
                e.stopPropagation();

                interceptActive = true;
                clearTimeout(interceptTimeout);
                interceptTimeout = setTimeout(function () {
                    interceptActive = false;
                }, 4000);

                addTorrentsItem.trigger('hover:enter');
            });

            addTorrentsItem.before(newItem);
            if (Lampa.Controller && Lampa.Controller.enabled().name === 'select') {
                Lampa.Controller.collectionSet(itemsContainer);
                Lampa.Controller.collectionFocus(newItem[0], itemsContainer);
            }
        }, 250);
    }

    if (window.appready) startPlugin();
    else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') startPlugin();
        });
    }
})();
